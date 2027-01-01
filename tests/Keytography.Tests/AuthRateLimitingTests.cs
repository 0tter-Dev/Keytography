using System.Collections.Concurrent;
using System.Data.Common;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Keytography.Api.Auth;
using Keytography.Api.RateLimiting;
using Keytography.Infrastructure;
using Keytography.Tests.TestSupport;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace Keytography.Tests;

/// <summary>Limite de tentativas dos endpoints de autenticacao (keytography-023): cada teste sobe a API com o limite que exercita.</summary>
public class AuthRateLimitingTests
{
    private const string AddressA = "192.0.2.10";
    private const string AddressB = "192.0.2.11";
    private const string Origin = SessionTestKit.AllowedOrigin;

    private static ApiFactory Factory(
        IEnumerable<(string Key, string Value)> settings,
        CommandLog? log = null,
        Action<IServiceCollection>? configureServices = null) =>
        new(
            settings.ToDictionary(s => s.Key, s => (string?)s.Value),
            configureServices: services =>
            {
                FakeRemoteIpStartupFilter.Register(services);
                if (log is not null)
                {
                    services.ConfigureDbContext<KeytographyDbContext>(options => options.AddInterceptors(log));
                }

                configureServices?.Invoke(services);
            });

    private static (string Key, string Value)[] Policy(string name, int permitLimit, int windowSeconds = 60) =>
        RateLimitSettings.Policy(name, permitLimit, windowSeconds);

    private static HttpRequestMessage Json(
        string path, object body, string? address = AddressA, string? origin = null, string? bearer = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        Decorate(request, address, origin, bearer);
        return request;
    }

    private static HttpRequestMessage Raw(string path, string json, string? address = AddressA)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        Decorate(request, address, null, null);
        return request;
    }

    private static void Decorate(HttpRequestMessage request, string? address, string? origin, string? bearer)
    {
        if (address is not null)
        {
            request.Headers.Add(FakeRemoteIpStartupFilter.Header, address);
        }

        if (origin is not null)
        {
            request.Headers.Add("Origin", origin);
        }

        if (bearer is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        }
    }

    private static object BodyFor(string path, int attempt = 0) => path switch
    {
        "/auth/login" => new LoginRequest("ana", "wrong-password-" + attempt),
        "/auth/register" => new RegisterRequest("ana", "ana@example.com", "supersecret1"),
        "/auth/verify-email" => new VerifyEmailRequest("not-a-token"),
        "/auth/forgot-password" => new ForgotPasswordRequest("ana@example.com"),
        "/auth/resend-verification" => new ResendVerificationRequest("ana@example.com"),
        "/auth/reset-password" => new ResetPasswordRequest("not-a-token", "supersecret1"),
        _ => throw new ArgumentOutOfRangeException(nameof(path))
    };

    private static int RetryAfterSeconds(HttpResponseMessage response) =>
        int.Parse(Assert.Single(response.Headers.GetValues("Retry-After")));

    private sealed class CommandLog : DbCommandInterceptor
    {
        private readonly ConcurrentQueue<string> _commands = new();

        public string[] Commands => _commands.ToArray();

        public void Clear() => _commands.Clear();

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            _commands.Enqueue(command.CommandText);
            return new ValueTask<InterceptionResult<DbDataReader>>(result);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            _commands.Enqueue(command.CommandText);
            return new ValueTask<InterceptionResult<int>>(result);
        }

        public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default)
        {
            _commands.Enqueue(command.CommandText);
            return new ValueTask<InterceptionResult<object>>(result);
        }
    }

    // --- Limite por endpoint e Retry-After ---------------------------------------------------------------------------

    [Theory]
    [InlineData("Login", "/auth/login", HttpStatusCode.Unauthorized)]
    [InlineData("Register", "/auth/register", HttpStatusCode.Created)]
    [InlineData("ForgotPassword", "/auth/forgot-password", HttpStatusCode.OK)]
    [InlineData("ResendVerification", "/auth/resend-verification", HttpStatusCode.OK)]
    [InlineData("VerifyEmail", "/auth/verify-email", HttpStatusCode.BadRequest)]
    [InlineData("ResetPassword", "/auth/reset-password", HttpStatusCode.BadRequest)]
    public async Task Attempts_beyond_the_limit_are_refused_with_429_and_Retry_After(string policy, string path, HttpStatusCode firstStatus)
    {
        using var factory = Factory(Policy(policy, permitLimit: 2, windowSeconds: 60));
        using var client = factory.CreateClient();

        var first = await client.SendAsync(Json(path, BodyFor(path)));
        var second = await client.SendAsync(Json(path, BodyFor(path)));
        var third = await client.SendAsync(Json(path, BodyFor(path)));

        Assert.Equal(firstStatus, first.StatusCode);
        Assert.NotEqual(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        Assert.InRange(RetryAfterSeconds(third), 1, 60);
        Assert.Equal("application/problem+json", third.Content.Headers.ContentType?.MediaType);
        using var problem = JsonDocument.Parse(await third.Content.ReadAsStringAsync());
        Assert.Equal(429, problem.RootElement.GetProperty("status").GetInt32());
    }

    [Fact]
    public async Task Change_password_is_limited_per_user_and_a_refused_attempt_neither_verifies_nor_changes_the_password()
    {
        var log = new CommandLog();
        using var factory = Factory(Policy("ChangePassword", permitLimit: 2), log);
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        var ana = await kit.LoginAsync("ana");
        var change = new ChangePasswordRequest(SessionTestKit.Password, "another-secret-1");
        var wrong = new ChangePasswordRequest("not-my-password", "another-secret-1");

        var first = await factory.CreateClient().SendAsync(Json("/auth/change-password", wrong, bearer: ana.AccessToken));
        var second = await factory.CreateClient().SendAsync(Json("/auth/change-password", wrong, bearer: ana.AccessToken));
        log.Clear();
        var third = await factory.CreateClient().SendAsync(Json("/auth/change-password", change, bearer: ana.AccessToken));

        Assert.Equal(HttpStatusCode.BadRequest, first.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        Assert.InRange(RetryAfterSeconds(third), 1, 60);
        // Nem a senha atual foi verificada (a leitura do usuario traz o hash) nem algo foi gravado.
        Assert.DoesNotContain(log.Commands, command => command.Contains("PasswordHash", StringComparison.Ordinal));
        Assert.DoesNotContain(log.Commands, command => command.StartsWith("UPDATE", StringComparison.OrdinalIgnoreCase)
                                                        || command.StartsWith("INSERT", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(HttpStatusCode.OK, (await kit.Client.SendAsync(new HttpRequestMessage(HttpMethod.Post, "/auth/login")
        {
            Content = JsonContent.Create(new LoginRequest("ana", SessionTestKit.Password))
        })).StatusCode);
    }

    [Fact]
    public async Task Change_password_limit_follows_the_user_not_the_address()
    {
        using var factory = Factory(Policy("ChangePassword", permitLimit: 1));
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        await kit.RegisterAsync("bob", "bob@example.com");
        var ana = await kit.LoginAsync("ana");
        var bob = await kit.LoginAsync("bob");
        var wrong = new ChangePasswordRequest("not-my-password", "another-secret-1");
        using var client = factory.CreateClient();

        var anaFirst = await client.SendAsync(Json("/auth/change-password", wrong, AddressA, bearer: ana.AccessToken));
        var anaFromOtherAddress = await client.SendAsync(Json("/auth/change-password", wrong, AddressB, bearer: ana.AccessToken));
        var bobSameAddress = await client.SendAsync(Json("/auth/change-password", wrong, AddressA, bearer: bob.AccessToken));

        Assert.Equal(HttpStatusCode.BadRequest, anaFirst.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, anaFromOtherAddress.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, bobSameAddress.StatusCode);
    }

    [Fact]
    public async Task The_limit_expires_with_the_window()
    {
        using var factory = Factory(Policy("Login", permitLimit: 2, windowSeconds: 1));
        using var client = factory.CreateClient();
        Assert.NotEqual(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login")))).StatusCode);
        Assert.NotEqual(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login")))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login")))).StatusCode);

        var watch = Stopwatch.StartNew();
        var status = HttpStatusCode.TooManyRequests;
        while (status == HttpStatusCode.TooManyRequests && watch.Elapsed < TimeSpan.FromSeconds(6))
        {
            await Task.Delay(200);
            status = (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login")))).StatusCode;
        }

        Assert.Equal(HttpStatusCode.Unauthorized, status);
    }

    // --- Invariante 1: 429 igual para conta existente e inexistente ----------------------------------------------------

    private static async Task<string> SnapshotAsync(HttpResponseMessage response)
    {
        var headers = response.Headers.Concat(response.Content.Headers)
            .Where(h => h.Key is not ("Date" or "Retry-After"))
            .OrderBy(h => h.Key, StringComparer.OrdinalIgnoreCase)
            .Select(h => $"{h.Key}:{string.Join(",", h.Value)}");
        return $"{(int)response.StatusCode}|{string.Join(";", headers)}|{await response.Content.ReadAsStringAsync()}";
    }

    [Fact]
    public async Task Login_429_is_identical_for_an_existing_and_a_missing_account()
    {
        using var factory = Factory(Policy("LoginIdentifier", permitLimit: 1));
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        using var client = factory.CreateClient();
        await client.SendAsync(Json("/auth/login", new LoginRequest("ana", "wrong-password"), origin: Origin));
        await client.SendAsync(Json("/auth/login", new LoginRequest("ghost", "wrong-password"), origin: Origin));

        var existing = await client.SendAsync(Json("/auth/login", new LoginRequest("ana", "wrong-password"), origin: Origin));
        var missing = await client.SendAsync(Json("/auth/login", new LoginRequest("ghost", "wrong-password"), origin: Origin));

        Assert.Equal(HttpStatusCode.TooManyRequests, existing.StatusCode);
        Assert.Equal(await SnapshotAsync(existing), await SnapshotAsync(missing));
    }

    [Fact]
    public async Task Forgot_password_429_is_identical_for_an_existing_and_a_missing_email()
    {
        using var factory = Factory(Policy("ForgotPasswordIdentifier", permitLimit: 1));
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        using var client = factory.CreateClient();
        await client.SendAsync(Json("/auth/forgot-password", new ForgotPasswordRequest("ana@example.com")));
        await client.SendAsync(Json("/auth/forgot-password", new ForgotPasswordRequest("ghost@example.com")));

        var existing = await client.SendAsync(Json("/auth/forgot-password", new ForgotPasswordRequest("ana@example.com")));
        var missing = await client.SendAsync(Json("/auth/forgot-password", new ForgotPasswordRequest("ghost@example.com")));

        Assert.Equal(HttpStatusCode.TooManyRequests, existing.StatusCode);
        Assert.Equal(await SnapshotAsync(existing), await SnapshotAsync(missing));
    }

    [Fact]
    public async Task Register_429_is_identical_whether_or_not_the_login_is_taken()
    {
        using var factory = Factory(Policy("Register", permitLimit: 1));
        using var client = factory.CreateClient();
        await client.SendAsync(Json("/auth/register", new RegisterRequest("ana", "ana@example.com", "supersecret1"), AddressA));
        await client.SendAsync(Json("/auth/register", new RegisterRequest("new", "new@example.com", "supersecret1"), AddressB));

        var taken = await client.SendAsync(Json("/auth/register", new RegisterRequest("ana", "ana@example.com", "supersecret1"), AddressA));
        var free = await client.SendAsync(Json("/auth/register", new RegisterRequest("other", "other@example.com", "supersecret1"), AddressB));

        Assert.Equal(HttpStatusCode.TooManyRequests, taken.StatusCode);
        Assert.Equal(await SnapshotAsync(taken), await SnapshotAsync(free));
    }

    [Theory]
    [InlineData("LoginIdentifier", "/auth/login")]
    [InlineData("ForgotPasswordIdentifier", "/auth/forgot-password")]
    [InlineData("ResendVerificationIdentifier", "/auth/resend-verification")]
    public async Task The_identifier_level_also_answers_429_with_the_policy_window_as_Retry_After(string policy, string path)
    {
        using var factory = Factory(Policy(policy, permitLimit: 1, windowSeconds: 90));
        using var client = factory.CreateClient();
        await client.SendAsync(Json(path, BodyFor(path)));

        var refused = await client.SendAsync(Json(path, BodyFor(path)));

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.InRange(RetryAfterSeconds(refused), 1, 90);
        Assert.Equal("application/problem+json", refused.Content.Headers.ContentType?.MediaType);
    }

    // --- Invariante 2: ninguem bloqueia a vitima ------------------------------------------------------------------------

    [Fact]
    public async Task An_address_that_exhausts_an_identifier_does_not_block_another_address_using_it()
    {
        using var factory = Factory(Policy("LoginIdentifier", permitLimit: 2));
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        using var client = factory.CreateClient();
        var wrong = new LoginRequest("ana", "wrong-password");

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Json("/auth/login", wrong, AddressA))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Json("/auth/login", wrong, AddressA))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json("/auth/login", wrong, AddressA))).StatusCode);

        // O atacante esgotou "ana" no proprio endereco: a vitima, de outro, entra; e o atacante ainda tenta outros logins.
        var victim = await client.SendAsync(Json("/auth/login", new LoginRequest("ana", SessionTestKit.Password), AddressB));
        var otherIdentifier = await client.SendAsync(Json("/auth/login", new LoginRequest("bob", "wrong-password"), AddressA));
        Assert.Equal(HttpStatusCode.OK, victim.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, otherIdentifier.StatusCode);
    }

    [Fact]
    public async Task The_address_limit_holds_across_identifiers_and_spares_other_addresses()
    {
        using var factory = Factory(Policy("Login", permitLimit: 3));
        using var client = factory.CreateClient();

        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await client.SendAsync(Json("/auth/login", new LoginRequest($"user{i}", "wrong-password"), AddressA))).StatusCode);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests,
            (await client.SendAsync(Json("/auth/login", new LoginRequest("user9", "wrong-password"), AddressA))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await client.SendAsync(Json("/auth/login", new LoginRequest("user0", "wrong-password"), AddressB))).StatusCode);
    }

    // --- Invariante 3: recusado e barato --------------------------------------------------------------------------------

    [Theory]
    [InlineData("Login", "/auth/login")]
    [InlineData("LoginIdentifier", "/auth/login")]
    [InlineData("Register", "/auth/register")]
    [InlineData("ForgotPassword", "/auth/forgot-password")]
    [InlineData("ForgotPasswordIdentifier", "/auth/forgot-password")]
    [InlineData("ResendVerification", "/auth/resend-verification")]
    [InlineData("ResendVerificationIdentifier", "/auth/resend-verification")]
    [InlineData("VerifyEmail", "/auth/verify-email")]
    [InlineData("ResetPassword", "/auth/reset-password")]
    public async Task A_refused_request_does_not_touch_the_database(string policy, string path)
    {
        var log = new CommandLog();
        using var factory = Factory(Policy(policy, permitLimit: 1), log);
        using var client = factory.CreateClient();
        Assert.NotEqual(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json(path, BodyFor(path)))).StatusCode);
        log.Clear();

        var refused = await client.SendAsync(Json(path, BodyFor(path)));

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.Empty(log.Commands);
    }

    [Fact]
    public async Task The_address_level_runs_before_the_body_is_read()
    {
        using var factory = Factory(Policy("Login", permitLimit: 1));
        using var client = factory.CreateClient();
        await client.SendAsync(Json("/auth/login", BodyFor("/auth/login")));

        // Um corpo que nao e JSON daria 400 ao ser lido; o limite responde antes.
        var refused = await client.SendAsync(Raw("/auth/login", "{this is not json"));
        var other = await client.SendAsync(Raw("/auth/login", "{this is not json", AddressB));

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, other.StatusCode);
    }

    // --- Corpo: teto de 16 KB e identificador hostil -----------------------------------------------------------------

    [Fact]
    public async Task A_body_above_the_ceiling_is_refused_with_413_before_the_database()
    {
        var log = new CommandLog();
        using var factory = Factory([], log);
        using var client = factory.CreateClient();
        var huge = new LoginRequest(new string('a', 20 * 1024), "wrong-password");

        var response = await client.SendAsync(Json("/auth/login", huge));

        await AssertProblem413Async(response);
        Assert.Empty(log.Commands);
    }

    [Fact]
    public async Task A_chunked_body_above_the_ceiling_is_refused_with_413()
    {
        var log = new CommandLog();
        // Sem Content-Length o servidor nao sabe o tamanho de antemao: so a leitura limitada pode recusar.
        using var factory = Factory([], log, services => services.AddSingleton<IStartupFilter, DropContentLengthStartupFilter>());
        using var client = factory.CreateClient();
        var payload = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new LoginRequest(new string('a', 20 * 1024), "wrong-password")));
        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/login") { Content = new StreamContent(new NonSeekableStream(payload)) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");

        var response = await client.SendAsync(request);

        await AssertProblem413Async(response);
        Assert.Empty(log.Commands);
    }

    [Fact]
    public async Task A_body_just_under_the_ceiling_is_still_handled()
    {
        using var factory = Factory([]);
        using var client = factory.CreateClient();

        var response = await client.SendAsync(Json("/auth/login", new LoginRequest("ana", new string('p', 15 * 1024))));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static async Task AssertProblem413Async(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(413, problem.GetProperty("status").GetInt32());
    }

    private sealed class DropContentLengthStartupFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) =>
            app =>
            {
                app.Use((context, nextMiddleware) =>
                {
                    context.Request.Headers.Remove("Content-Length");
                    return nextMiddleware(context);
                });
                next(app);
            };
    }

    private sealed class NonSeekableStream(byte[] bytes) : Stream
    {
        private readonly MemoryStream _inner = new(bytes);

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => _inner.Read(buffer, offset, Math.Min(count, 1024));

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [Fact]
    public void Identifiers_that_mean_the_same_share_a_key_and_the_key_has_a_fixed_size()
    {
        var ana = RateLimitKeys.Identifier("ana");

        Assert.Equal(ana, RateLimitKeys.Identifier("  ANA "));
        Assert.Equal(ana, RateLimitKeys.Identifier("ａｎａ")); // largura total: Unicode equivalente (NFKC)
        Assert.NotEqual(ana, RateLimitKeys.Identifier("bob"));
        Assert.Equal(32, ana.Length);
        Assert.Equal(32, RateLimitKeys.Identifier(new string('x', 2_000_000)).Length);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("a\u0000b\r\n\t")]
    [InlineData("a\ufffeb")] // caractere invalido para o Normalize
    [InlineData("\u202egnp.exe")]
    public void Hostile_identifiers_become_a_fixed_size_key(string? identifier) =>
        Assert.Equal(32, RateLimitKeys.Identifier(identifier).Length);

    [Fact]
    public void An_unpaired_surrogate_does_not_break_the_key()
    {
        // Fora de InlineData: o xUnit nao preserva um par substituto solto em argumentos de teoria.
        var identifier = "a" + (char)0xD800 + "b";

        Assert.ThrowsAny<ArgumentException>(() => identifier.Normalize(NormalizationForm.FormKC));
        Assert.Equal(32, RateLimitKeys.Identifier(identifier).Length);
    }

    // --- Invariante 4: memoria limitada ---------------------------------------------------------------------------------

    [Fact]
    public async Task Invented_identifiers_of_an_address_already_limited_do_not_create_partitions()
    {
        using var factory = Factory([.. Policy("Login", permitLimit: 3)]);
        using var client = factory.CreateClient();

        for (var i = 0; i < 300; i++)
        {
            await client.SendAsync(Json("/auth/login", new LoginRequest($"invented-{i}", "wrong-password")));
        }

        Assert.Equal(3, factory.Services.GetRequiredService<AuthRateLimiter>().PartitionsCreated);
    }

    // --- Concorrencia no limite -------------------------------------------------------------------------------------------

    [Fact]
    public async Task Concurrent_requests_never_pass_the_address_limit()
    {
        using var factory = Factory(Policy("VerifyEmail", permitLimit: 10));
        using var client = factory.CreateClient();

        var responses = await Task.WhenAll(Enumerable.Range(0, 60)
            .Select(_ => client.SendAsync(Json("/auth/verify-email", BodyFor("/auth/verify-email")))));

        Assert.Equal(10, responses.Count(r => r.StatusCode != HttpStatusCode.TooManyRequests));
    }

    [Fact]
    public async Task Concurrent_requests_never_pass_the_identifier_limit()
    {
        using var factory = Factory(Policy("LoginIdentifier", permitLimit: 5));
        using var client = factory.CreateClient();

        var responses = await Task.WhenAll(Enumerable.Range(0, 40)
            .Select(i => client.SendAsync(Json("/auth/login", new LoginRequest("ghost", "wrong-password-" + i)))));

        Assert.Equal(5, responses.Count(r => r.StatusCode != HttpStatusCode.TooManyRequests));
    }

    // --- Invariante 5: endereco confiavel -----------------------------------------------------------------------------------

    private static HttpRequestMessage ForwardedLogin(string? remote, string forwardedFor)
    {
        var request = Json("/auth/login", BodyFor("/auth/login"), remote);
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        return request;
    }

    [Fact]
    public async Task A_forged_forwarded_for_does_not_change_the_partition()
    {
        using var factory = Factory([.. Policy("Login", permitLimit: 2), ("Proxy:KnownNetworks:0", "10.0.0.0/8")]);
        using var client = factory.CreateClient();

        var statuses = new List<HttpStatusCode>();
        foreach (var forged in new[] { "203.0.113.1", "203.0.113.2", "203.0.113.3" })
        {
            statuses.Add((await client.SendAsync(ForwardedLogin("198.51.100.20", forged))).StatusCode);
        }

        Assert.Equal([HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.TooManyRequests], statuses);
    }

    [Fact]
    public async Task A_declared_proxy_partitions_by_the_client_it_forwards()
    {
        using var factory = Factory([.. Policy("Login", permitLimit: 2), ("Proxy:KnownNetworks:0", "10.0.0.0/8")]);
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ForwardedLogin("10.1.2.3", "203.0.113.9"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ForwardedLogin("10.1.2.3", "203.0.113.9"))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(ForwardedLogin("10.1.2.3", "203.0.113.9"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(ForwardedLogin("10.1.2.3", "203.0.113.10"))).StatusCode);
    }

    [Fact]
    public async Task A_connection_without_an_address_shares_one_partition_and_is_still_limited()
    {
        using var factory = Factory([.. Policy("Login", permitLimit: 2), ("Proxy:KnownNetworks:0", "10.0.0.0/8")]);
        using var client = factory.CreateClient();

        var statuses = new List<HttpStatusCode>();
        foreach (var forged in new[] { "203.0.113.1", "203.0.113.2", "203.0.113.3" })
        {
            statuses.Add((await client.SendAsync(ForwardedLogin(null, forged))).StatusCode);
        }

        Assert.Equal([HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.TooManyRequests], statuses);
    }

    [Theory]
    [InlineData("192.0.2.10", "addr:v4:192.0.2.10")]
    [InlineData("::ffff:192.0.2.10", "addr:v4:192.0.2.10")]
    [InlineData("2001:db8:0:1::1", "addr:v6:20010DB800000001")]
    [InlineData("2001:db8:0:1:ffff:ffff:ffff:ffff", "addr:v6:20010DB800000001")]
    [InlineData("2001:db8:0:2::1", "addr:v6:20010DB800000002")]
    public void The_address_key_maps_v4_mapped_and_groups_v6_by_the_64_bit_prefix(string address, string expected)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(address);

        Assert.Equal(expected, RateLimitKeys.Address(context));
    }

    [Fact]
    public void A_connection_without_an_address_has_its_own_key() =>
        Assert.Equal("addr:none", RateLimitKeys.Address(new DefaultHttpContext()));

    [Fact]
    public async Task Addresses_of_the_same_v6_network_share_the_limit()
    {
        using var factory = Factory(Policy("Login", permitLimit: 2));
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), "2001:db8:0:1::1"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), "2001:db8:0:1::2"))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), "2001:db8:0:1::3"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), "2001:db8:0:2::1"))).StatusCode);
    }

    // --- Invariante 6: o 429 chega ao navegador ---------------------------------------------------------------------------

    [Fact]
    public async Task The_429_carries_the_CORS_headers_and_exposes_Retry_After()
    {
        using var factory = Factory(Policy("Login", permitLimit: 1));
        using var client = factory.CreateClient();
        await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), origin: Origin));

        var refused = await client.SendAsync(Json("/auth/login", BodyFor("/auth/login"), origin: Origin));

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.Equal(Origin, Assert.Single(refused.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Contains("Retry-After", string.Join(",", refused.Headers.GetValues("Access-Control-Expose-Headers")));
        Assert.True(refused.Headers.Contains("Retry-After"));
    }

    // --- Configuracao ----------------------------------------------------------------------------------------------------------

    [Fact]
    public void The_defaults_are_the_approved_ones_and_valid()
    {
        var options = new RateLimitingOptions();

        options.Validate();
        Assert.Equal((10, 900), (options.Login.PermitLimit, options.Login.WindowSeconds));
        Assert.Equal((5, 900), (options.LoginIdentifier.PermitLimit, options.LoginIdentifier.WindowSeconds));
        Assert.Equal((5, 3600), (options.Register.PermitLimit, options.Register.WindowSeconds));
        Assert.Equal((5, 3600), (options.ForgotPassword.PermitLimit, options.ForgotPassword.WindowSeconds));
        Assert.Equal((3, 3600), (options.ForgotPasswordIdentifier.PermitLimit, options.ForgotPasswordIdentifier.WindowSeconds));
        // O reenvio da verificacao tem os mesmos valores do forgot-password (keytography-024).
        Assert.Equal((5, 3600), (options.ResendVerification.PermitLimit, options.ResendVerification.WindowSeconds));
        Assert.Equal((3, 3600), (options.ResendVerificationIdentifier.PermitLimit, options.ResendVerificationIdentifier.WindowSeconds));
        Assert.Equal((10, 900), (options.VerifyEmail.PermitLimit, options.VerifyEmail.WindowSeconds));
        Assert.Equal((10, 900), (options.ResetPassword.PermitLimit, options.ResetPassword.WindowSeconds));
        Assert.Equal((5, 900), (options.ChangePassword.PermitLimit, options.ChangePassword.WindowSeconds));
    }

    [Theory]
    [InlineData("Login", "PermitLimit", "0")]
    [InlineData("Login", "PermitLimit", "1001")]
    [InlineData("Login", "WindowSeconds", "0")]
    [InlineData("Login", "WindowSeconds", "86401")]
    [InlineData("ChangePassword", "PermitLimit", "-1")]
    [InlineData("ForgotPasswordIdentifier", "WindowSeconds", "999999")]
    [InlineData("ResendVerification", "PermitLimit", "0")]
    [InlineData("ResendVerificationIdentifier", "WindowSeconds", "999999")]
    public void A_value_out_of_range_fails_at_startup_without_echoing_it(string policy, string key, string value)
    {
        using var factory = Factory([($"RateLimiting:{policy}:{key}", value)]);

        var failure = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        var message = string.Join(" | ", Chain(failure).Select(e => e.Message));
        Assert.Contains($"RateLimiting:{policy}", message);
        if (value.Length > 2)
        {
            Assert.DoesNotContain(value, message);
        }
    }

    private static IEnumerable<Exception> Chain(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException!)
        {
            yield return current;
            if (current.InnerException is null)
            {
                yield break;
            }
        }
    }
}
