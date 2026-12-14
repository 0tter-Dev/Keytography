using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Keytography.Api.Auth;
using Keytography.Api.Vault;
using Keytography.Domain;
using Keytography.Infrastructure;
using Keytography.Tests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Keytography.Tests.TestSupport.SessionTestKit;

namespace Keytography.Tests;

/// <summary>
/// Troca de senha por quem esta logado (keytography-012, ADR-0008): DEK pela copia do dono, gravacao
/// unica e condicionada, so a sessao atual sobrevive e nenhuma corrida desfaz um reset.
/// </summary>
public class PasswordChangeTests : IDisposable
{
    private const string OldPassword = SessionTestKit.Password;
    private const string NewPassword = "outra-senha-forte-2";
    private const string Secret = "segredo-da-conta";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly ApiFactory _factory = new();
    private readonly SessionTestKit _kit;

    public PasswordChangeTests()
    {
        _kit = new SessionTestKit(_factory);
    }

    public void Dispose() => _factory.Dispose();

    // --- apoio -----------------------------------------------------------------------------

    private async Task<Login> SignUpAsync(string login = "ana")
    {
        await _kit.RegisterAsync(login, $"{login}@example.com");
        return await _kit.LoginAsync(login);
    }

    private Task<HttpResponseMessage> ChangeAsync(Login? login, string currentPassword, string newPassword)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/change-password")
        {
            Content = JsonContent.Create(new ChangePasswordRequest(currentPassword, newPassword))
        };
        if (login is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.AccessToken);
        }

        return _kit.Client.SendAsync(request);
    }

    private Task<HttpResponseMessage> PasswordLoginAsync(string password, string login = "ana") =>
        _kit.Client.PostAsJsonAsync("/auth/login", new LoginRequest(login, password));

    private async Task<string> RequestResetTokenAsync(string email = "ana@example.com")
    {
        (await _kit.Client.PostAsJsonAsync("/auth/forgot-password", new ForgotPasswordRequest(email))).EnsureSuccessStatusCode();
        return AuthTestHelper.ExtractToken(_factory.EmailSender.SentEmails.Last(e => e.Subject.Contains("Redefinição")).Body);
    }

    private Task<HttpResponseMessage> ResetAsync(string token, string newPassword) =>
        _kit.Client.PostAsJsonAsync("/auth/reset-password", new ResetPasswordRequest(token, newPassword));

    private Task<HttpResponseMessage> RefreshAsync(Login login) =>
        _kit.SendAsync(HttpMethod.Post, "/auth/refresh", refreshCookie: login.RefreshCookie);

    private async Task<Guid> CreateEntryAsync(Login login)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/vault/entries")
        {
            Content = JsonContent.Create(new CreateVaultEntryRequest("Conta", "ana", Secret, null))
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.AccessToken);
        var response = await _kit.Client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<VaultEntryDetailResponse>(JsonOptions))!.Id;
    }

    private async Task<string> ReadSecretAsync(string accessToken, Guid entryId)
    {
        var response = await _kit.SendAsync(HttpMethod.Get, $"/vault/entries/{entryId}", accessToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<VaultEntryDetailResponse>(JsonOptions))!.Password;
    }

    private async Task<T> QueryAsync<T>(Func<KeytographyDbContext, Task<T>> query)
    {
        await using var scope = _factory.Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<KeytographyDbContext>());
    }

    private sealed record Credentials(
        string PasswordHash, Guid Stamp, string Salt, string OwnerWrappedDek, string RecoveryWrappedDek, int HistoryCount);

    /// <summary>Tudo o que uma troca grava sobre as credenciais, para afirmar que nada mudou.</summary>
    private Task<Credentials> CredentialsAsync() => QueryAsync(async db =>
    {
        var user = await db.Users.AsNoTracking().SingleAsync();
        var key = await db.VaultKeys.AsNoTracking().SingleAsync();
        return new Credentials(
            user.PasswordHash, user.SecurityStamp, Convert.ToBase64String(key.Argon2Salt),
            Convert.ToBase64String(key.OwnerWrappedDek), Convert.ToBase64String(key.RecoveryWrappedDek),
            await db.UserPasswordHistories.CountAsync());
    });

    private Task<List<string>> HistoryHashesAsync() => QueryAsync(async db =>
        (await db.UserPasswordHistories.AsNoTracking().ToListAsync()).Select(h => h.PasswordHash).ToList());

    private static async Task<string> FieldWithErrorAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("errors").EnumerateObject().Single().Name;
    }

    private static bool ReadsVaultKey(string sql) => sql.Contains("FROM \"VaultKeys\"", StringComparison.Ordinal);

    // --- caminho feliz ---------------------------------------------------------------------

    [Fact]
    public async Task Change_replaces_the_password_keeps_the_vault_readable_and_records_the_previous_hash()
    {
        var login = await SignUpAsync();
        var entryId = await CreateEntryAsync(login);
        var before = await CredentialsAsync();

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var after = await CredentialsAsync();
        Assert.NotEqual(before.Salt, after.Salt);
        Assert.NotEqual(before.OwnerWrappedDek, after.OwnerWrappedDek);
        Assert.Equal(before.RecoveryWrappedDek, after.RecoveryWrappedDek);
        Assert.Equal(before.PasswordHash, Assert.Single(await HistoryHashesAsync()));

        // A sessao atual segue com a mesma DEK.
        Assert.Equal(Secret, await ReadSecretAsync(login.AccessToken, entryId));

        Assert.Equal(HttpStatusCode.Unauthorized, (await PasswordLoginAsync(OldPassword)).StatusCode);
        var newLogin = await PasswordLoginAsync(NewPassword);
        Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);
        var token = (await newLogin.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!.Token;
        Assert.Equal(Secret, await ReadSecretAsync(token, entryId));
    }

    [Fact]
    public async Task Only_the_session_that_changed_the_password_survives()
    {
        var current = await SignUpAsync();
        var other = await _kit.LoginAsync("ana");

        Assert.Equal(HttpStatusCode.NoContent, (await ChangeAsync(current, OldPassword, NewPassword)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(current)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await RefreshAsync(current)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _kit.MeAsync(other)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(other)).StatusCode);

        var revoked = await _kit.LoadSessionAsync(other.SessionId);
        Assert.Equal(SessionRevocationReason.PasswordChange, revoked.RevokedReason);
        Assert.Null(_factory.DekCache.Get(other.SessionId));
        Assert.NotNull(_factory.DekCache.Get(current.SessionId));
        Assert.Null((await _kit.LoadSessionAsync(current.SessionId)).RevokedAt);
    }

    [Fact]
    public async Task Change_works_without_a_cached_dek_and_does_not_put_one_back()
    {
        var login = await SignUpAsync();
        _factory.DekCache.Remove(login.SessionId); // como depois de um reinicio do servidor

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Null(_factory.DekCache.Get(login.SessionId));
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync(NewPassword)).StatusCode);
    }

    [Fact]
    public async Task A_reset_link_issued_before_the_change_no_longer_works()
    {
        var login = await SignUpAsync();
        var resetToken = await RequestResetTokenAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await ChangeAsync(login, OldPassword, NewPassword)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await ResetAsync(resetToken, "senha-do-link-9")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync(NewPassword)).StatusCode);
    }

    [Fact]
    public async Task Long_non_ascii_passwords_work_at_the_next_login()
    {
        var login = await SignUpAsync();
        var password = string.Concat(Enumerable.Repeat("çã€日本 ", 200));

        Assert.Equal(HttpStatusCode.NoContent, (await ChangeAsync(login, OldPassword, password)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync(password)).StatusCode);
    }

    // --- entradas recusadas ----------------------------------------------------------------

    [Fact]
    public async Task Wrong_current_password_is_a_field_error_not_a_401_and_changes_nothing()
    {
        var login = await SignUpAsync();
        var other = await _kit.LoginAsync("ana");
        var resetToken = await RequestResetTokenAsync();
        var before = await CredentialsAsync();

        var response = await ChangeAsync(login, "senha-errada-1", NewPassword);

        Assert.Equal("currentPassword", await FieldWithErrorAsync(response));
        Assert.Equal(before, await CredentialsAsync());
        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(login)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(other)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ResetAsync(resetToken, "senha-do-link-9")).StatusCode);
    }

    [Theory]
    [InlineData("curta12")]
    [InlineData("")]
    [InlineData(OldPassword)]
    public async Task A_short_or_unchanged_new_password_is_refused_without_changes(string newPassword)
    {
        var login = await SignUpAsync();
        var before = await CredentialsAsync();

        var response = await ChangeAsync(login, OldPassword, newPassword);

        Assert.Equal("newPassword", await FieldWithErrorAsync(response));
        Assert.Equal(before, await CredentialsAsync());
    }

    [Fact]
    public async Task Change_requires_an_authenticated_session()
    {
        await SignUpAsync();
        var before = await CredentialsAsync();

        var response = await ChangeAsync(null, OldPassword, NewPassword);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(before, await CredentialsAsync());
    }

    // --- atomicidade -----------------------------------------------------------------------

    [Fact]
    public async Task A_failure_while_writing_leaves_everything_as_it_was()
    {
        var login = await SignUpAsync();
        var other = await _kit.LoginAsync("ana");
        var resetToken = await RequestResetTokenAsync();
        var before = await CredentialsAsync();
        await QueryAsync(db => db.Database.ExecuteSqlRawAsync(
            "CREATE TRIGGER falha BEFORE INSERT ON \"UserPasswordHistories\" BEGIN SELECT RAISE(ABORT, 'falha injetada'); END;"));

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(before, await CredentialsAsync());
        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(login)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(other)).StatusCode);
        Assert.NotNull(_factory.DekCache.Get(other.SessionId));
        Assert.Null((await QueryAsync(db => db.UserTokens.AsNoTracking().SingleAsync(t => t.Token == resetToken))).UsedAt);
    }

    // --- corridas --------------------------------------------------------------------------

    [Fact]
    public async Task A_reset_concluded_while_changing_wins_and_the_change_is_discarded()
    {
        var login = await SignUpAsync();
        var resetToken = await RequestResetTokenAsync();
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () => (await ResetAsync(resetToken, "senha-do-reset-3")).EnsureSuccessStatusCode());

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync("senha-do-reset-3")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PasswordLoginAsync(NewPassword)).StatusCode);
        Assert.Single(await HistoryHashesAsync());
    }

    [Fact]
    public async Task Of_two_changes_from_the_same_session_only_one_is_written()
    {
        var login = await SignUpAsync();
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () => (await ChangeAsync(login, OldPassword, "a-que-venceu-4")).EnsureSuccessStatusCode());

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync("a-que-venceu-4")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PasswordLoginAsync(NewPassword)).StatusCode);
        Assert.Single(await HistoryHashesAsync());
        Assert.Equal(HttpStatusCode.OK, (await _kit.MeAsync(login)).StatusCode);
    }

    [Fact]
    public async Task A_change_that_loses_to_another_session_answers_401()
    {
        var first = await SignUpAsync();
        var second = await _kit.LoginAsync("ana");
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () => (await ChangeAsync(second, OldPassword, "a-que-venceu-4")).EnsureSuccessStatusCode());

        var response = await ChangeAsync(first, OldPassword, NewPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync("a-que-venceu-4")).StatusCode);
        Assert.Single(await HistoryHashesAsync());
    }

    [Fact]
    public async Task A_session_ended_while_changing_changes_nothing()
    {
        var login = await SignUpAsync();
        var before = await CredentialsAsync();
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () =>
            (await _kit.SendAsync(HttpMethod.Post, "/auth/logout", refreshCookie: login.RefreshCookie)).EnsureSuccessStatusCode());

        var response = await ChangeAsync(login, OldPassword, NewPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(before, await CredentialsAsync());
    }

    [Fact]
    public async Task A_reset_that_overlaps_a_change_still_applies_and_records_the_replaced_hash()
    {
        var login = await SignUpAsync();
        var resetToken = await RequestResetTokenAsync();
        var originalHash = (await CredentialsAsync()).PasswordHash;
        string? changedHash = null;
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () =>
        {
            (await ChangeAsync(login, OldPassword, NewPassword)).EnsureSuccessStatusCode();
            changedHash = (await CredentialsAsync()).PasswordHash;
        });

        var response = await ResetAsync(resetToken, "senha-do-reset-3");

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PasswordLoginAsync("senha-do-reset-3")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PasswordLoginAsync(NewPassword)).StatusCode);
        Assert.Equal(new[] { originalHash, changedHash! }.Order(), (await HistoryHashesAsync()).Order());
        Assert.Equal(HttpStatusCode.Unauthorized, (await _kit.MeAsync(login)).StatusCode);
    }

    [Fact]
    public async Task A_refresh_that_overlaps_the_change_does_not_end_the_session_that_changed()
    {
        var login = await SignUpAsync();
        _factory.Sql.AfterFirstRead(
            sql => sql.Contains("\"PreviousRefreshTokenHash\" = ", StringComparison.Ordinal),
            async () => (await ChangeAsync(login, OldPassword, NewPassword)).EnsureSuccessStatusCode());

        var response = await RefreshAsync(login);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var token = (await response.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!.Token;
        Assert.Equal(HttpStatusCode.OK, (await _kit.SendAsync(HttpMethod.Get, "/auth/me", token)).StatusCode);
        Assert.Null((await _kit.LoadSessionAsync(login.SessionId)).RevokedAt);
    }

    /// <summary>A troca conclui entre a verificacao da senha antiga e a leitura da chave.</summary>
    [Fact]
    public async Task A_login_with_the_old_password_that_reads_the_new_key_gets_401()
    {
        var current = await SignUpAsync();
        _factory.Sql.AfterFirstRead(
            sql => sql.Contains("\"Login\" = ", StringComparison.Ordinal),
            async () => (await ChangeAsync(current, OldPassword, NewPassword)).EnsureSuccessStatusCode());

        var response = await PasswordLoginAsync(OldPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    /// <summary>A troca conclui depois de o login ja ter a chave antiga decifrada.</summary>
    [Fact]
    public async Task A_login_with_the_old_password_overtaken_by_the_change_gets_no_session()
    {
        var current = await SignUpAsync();
        _factory.Sql.AfterFirstRead(ReadsVaultKey, async () => (await ChangeAsync(current, OldPassword, NewPassword)).EnsureSuccessStatusCode());

        var response = await PasswordLoginAsync(OldPassword);

        Assert.True(_factory.Sql.Fired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var active = await QueryAsync(db => db.UserSessions.AsNoTracking().Where(s => s.RevokedAt == null).Select(s => s.Id).ToListAsync());
        Assert.Equal(current.SessionId, Assert.Single(active));
    }
}
