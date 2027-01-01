using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Keytography.Api.Auth;
using Keytography.Domain;
using Keytography.Infrastructure;
using Keytography.Infrastructure.Email;
using Keytography.Tests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Keytography.Tests;

/// <summary>
/// keytography-024 pela API: reenvio da verificacao, teto por conta, resposta independente da entrega, registro sem
/// vazamento e endereco estrito no cadastro.
/// </summary>
public class EmailDeliveryApiTests
{
    private const string Password = "supersecret1";
    private const string SmtpPassword = "smtp-senha-de-teste-0123";
    private const string Secret = "SEGREDO-DA-EXCECAO";

    private static Task<HttpResponseMessage> RegisterAsync(HttpClient client, string login, string email) =>
        client.PostAsJsonAsync("/auth/register", new RegisterRequest(login, email, Password));

    private static Task<HttpResponseMessage> ResendAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/auth/resend-verification", new ResendVerificationRequest(email));

    private static Task<HttpResponseMessage> ForgotAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/auth/forgot-password", new ForgotPasswordRequest(email));

    private static async Task<string> SnapshotAsync(HttpResponseMessage response)
    {
        var headers = response.Headers.Concat(response.Content.Headers)
            .Where(header => header.Key != "Date")
            .OrderBy(header => header.Key, StringComparer.Ordinal)
            .Select(header => $"{header.Key}={string.Join(",", header.Value)}");
        return $"{(int)response.StatusCode}\n{string.Join("\n", headers)}\n{await response.Content.ReadAsStringAsync()}";
    }

    private static async Task<List<UserToken>> TokensAsync(ApiFactory factory, string email, UserTokenPurpose purpose)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<KeytographyDbContext>();
        var userId = await db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync();
        var tokens = await db.UserTokens.Where(t => t.UserId == userId && t.Purpose == purpose).ToListAsync();
        return tokens.OrderBy(t => t.CreatedAt).ToList();
    }

    private static int EmailsTo(ApiFactory factory, string email, string subjectPart) =>
        factory.EmailSender.SentEmails.Count(e => e.ToEmail == email && e.Subject.Contains(subjectPart));

    // --- Cadastro: endereco estrito (invariante 8) ------------------------------------------------------------------

    public static TheoryData<string> HostileAddresses() => new()
    {
        "ana@example.com\r\nBcc: vitima@example.com",
        "ana@example.com, outra@example.com",
        "Ana <ana@example.com>",
        "ana @example.com",
        "ana@example",
        "sem-arroba",
        "ana@example.com\nSubject: injetado",
        "a@" + new string('b', 300) + ".com",
        new string('a', 70) + "@example.com"
    };

    [Theory]
    [MemberData(nameof(HostileAddresses))]
    public async Task Register_refuses_a_hostile_address_with_400_on_the_email_field_and_sends_nothing(string address)
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        var response = await RegisterAsync(client, "ana", address);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(problem.RootElement.GetProperty("errors").TryGetProperty("email", out var errors));
        Assert.NotEmpty(errors.EnumerateArray());
        Assert.Empty(factory.EmailSender.SentEmails);
        using var scope = factory.Services.CreateScope();
        Assert.False(await scope.ServiceProvider.GetRequiredService<KeytographyDbContext>().Users.AnyAsync());
    }

    [Fact]
    public async Task Register_sends_the_verification_email_to_the_stored_lowercase_address_with_the_validity_and_the_token()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        var response = await RegisterAsync(client, "ana", "  Ana@Example.COM ");

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var email = Assert.Single(factory.EmailSender.SentEmails);
        Assert.Equal("ana@example.com", email.ToEmail);
        Assert.Equal(AuthEmailTemplates.VerificationSubject, email.Subject);
        Assert.Contains("vale por 24 horas", email.Body);
        var token = Assert.Single(await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification));
        Assert.Equal(token.Token, AuthTestHelper.ExtractToken(email.Body));
        Assert.Equal(TimeSpan.FromHours(24), token.ExpiresAt - token.CreatedAt);
    }

    [Fact]
    public async Task Forgot_password_sends_to_the_stored_address_even_when_the_request_uses_other_letter_case()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await AuthTestHelper.RegisterVerifyAndLoginAsync(client, factory.EmailSender, "ana", "ana@example.com", Password);

        await ForgotAsync(client, "  ANA@EXAMPLE.COM ");

        var email = Assert.Single(factory.EmailSender.SentEmails, e => e.Subject == AuthEmailTemplates.PasswordResetSubject);
        Assert.Equal("ana@example.com", email.ToEmail);
        Assert.Contains("vale por 1 hora", email.Body);
        Assert.DoesNotContain("1 horas", email.Body);
    }

    // --- Reenvio da verificacao (invariantes 3, 4 e 5) --------------------------------------------------------------

    [Fact]
    public async Task Resend_issues_a_new_token_and_only_the_latest_one_confirms_the_email()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        var first = AuthTestHelper.ExtractToken(factory.EmailSender.SentEmails.Last().Body);

        var response = await ResendAsync(client, " ANA@example.com ");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(2, EmailsTo(factory, "ana@example.com", AuthEmailTemplates.VerificationSubject));
        var second = AuthTestHelper.ExtractToken(factory.EmailSender.SentEmails.Last().Body);
        Assert.NotEqual(first, second);
        var stale = await client.PostAsJsonAsync("/auth/verify-email", new VerifyEmailRequest(first));
        Assert.Equal(HttpStatusCode.BadRequest, stale.StatusCode);
        var current = await client.PostAsJsonAsync("/auth/verify-email", new VerifyEmailRequest(second));
        Assert.Equal(HttpStatusCode.OK, current.StatusCode);
    }

    [Fact]
    public async Task Resend_does_nothing_for_an_account_that_is_already_verified_or_does_not_exist()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await AuthTestHelper.RegisterVerifyAndLoginAsync(client, factory.EmailSender, "ana", "ana@example.com", Password);
        var before = factory.EmailSender.SentEmails.Count;

        await ResendAsync(client, "ana@example.com");
        await ResendAsync(client, "ghost@example.com");

        Assert.Equal(before, factory.EmailSender.SentEmails.Count);
        Assert.Single(await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification));
    }

    [Fact]
    public async Task Resend_answers_the_same_for_an_existing_a_missing_a_verified_and_an_over_the_ceiling_account()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        await AuthTestHelper.RegisterVerifyAndLoginAsync(client, factory.EmailSender, "bia", "bia@example.com", Password);
        await RegisterAsync(client, "carla", "carla@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour - 1; i++)
        {
            await ResendAsync(client, "carla@example.com");
        }

        var existing = await SnapshotAsync(await ResendAsync(client, "ana@example.com"));
        var missing = await SnapshotAsync(await ResendAsync(client, "ghost@example.com"));
        var verified = await SnapshotAsync(await ResendAsync(client, "bia@example.com"));
        var overTheCeiling = await SnapshotAsync(await ResendAsync(client, "carla@example.com"));

        Assert.StartsWith("200", existing);
        Assert.Equal(existing, missing);
        Assert.Equal(existing, verified);
        Assert.Equal(existing, overTheCeiling);
        Assert.Equal(2, EmailsTo(factory, "ana@example.com", AuthEmailTemplates.VerificationSubject));
        Assert.Equal(1, EmailsTo(factory, "bia@example.com", AuthEmailTemplates.VerificationSubject));
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, EmailsTo(factory, "carla@example.com", AuthEmailTemplates.VerificationSubject));
    }

    [Fact]
    public async Task Forgot_password_answers_the_same_for_an_existing_a_missing_and_an_over_the_ceiling_account()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        await RegisterAsync(client, "carla", "carla@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour; i++)
        {
            await ForgotAsync(client, "carla@example.com");
        }

        var existing = await SnapshotAsync(await ForgotAsync(client, "ana@example.com"));
        var missing = await SnapshotAsync(await ForgotAsync(client, "ghost@example.com"));
        var overTheCeiling = await SnapshotAsync(await ForgotAsync(client, "carla@example.com"));

        Assert.StartsWith("200", existing);
        Assert.Equal(existing, missing);
        Assert.Equal(existing, overTheCeiling);
        Assert.Equal(1, EmailsTo(factory, "ana@example.com", AuthEmailTemplates.PasswordResetSubject));
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, EmailsTo(factory, "carla@example.com", AuthEmailTemplates.PasswordResetSubject));
    }

    [Fact]
    public async Task The_resend_response_has_its_own_text_not_the_reset_one()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        var resend = await (await ResendAsync(client, "ghost@example.com")).Content.ReadAsStringAsync();

        Assert.Contains("aguardando confirmação", resend);
        Assert.DoesNotContain("redefinição", resend);
    }

    // --- Teto por conta e finalidade (invariante 6) -----------------------------------------------------------------

    [Fact]
    public async Task Above_the_ceiling_nothing_is_created_invalidated_or_sent_and_the_valid_token_still_works()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour - 1; i++)
        {
            await ResendAsync(client, "ana@example.com");
        }

        var latest = AuthTestHelper.ExtractToken(factory.EmailSender.SentEmails.Last().Body);
        var emailsAtTheCeiling = factory.EmailSender.SentEmails.Count;
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, (await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification)).Count);

        await ResendAsync(client, "ana@example.com");
        await ResendAsync(client, "ana@example.com");

        Assert.Equal(emailsAtTheCeiling, factory.EmailSender.SentEmails.Count);
        var tokens = await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification);
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, tokens.Count);
        Assert.Equal(latest, Assert.Single(tokens, t => t.UsedAt is null).Token);
        var confirm = await client.PostAsJsonAsync("/auth/verify-email", new VerifyEmailRequest(latest));
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
    }

    [Fact]
    public async Task The_ceiling_window_is_one_hour()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour; i++)
        {
            await ResendAsync(client, "ana@example.com");
        }

        var suppressed = factory.EmailSender.SentEmails.Count;
        factory.Time.Advance(TimeSpan.FromMinutes(59));
        await ResendAsync(client, "ana@example.com");
        Assert.Equal(suppressed, factory.EmailSender.SentEmails.Count);

        factory.Time.Advance(TimeSpan.FromMinutes(2));
        await ResendAsync(client, "ana@example.com");
        Assert.Equal(suppressed + 1, factory.EmailSender.SentEmails.Count);
    }

    [Fact]
    public async Task The_ceiling_is_per_purpose()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour; i++)
        {
            await ResendAsync(client, "ana@example.com");
        }

        await ForgotAsync(client, "ana@example.com");

        Assert.Equal(1, EmailsTo(factory, "ana@example.com", AuthEmailTemplates.PasswordResetSubject));
    }

    [Fact]
    public async Task The_ceiling_is_counted_in_the_database_so_it_survives_a_restart()
    {
        using var first = new ApiFactory();
        using var client = first.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        for (var i = 0; i < EmailTokenIssuer.CeilingPerHour; i++)
        {
            await ForgotAsync(client, "ana@example.com");
        }

        // "Reinicio": outra instancia da API, sem nenhuma memoria, sobre o mesmo banco.
        using var restarted = new ApiFactory(new Dictionary<string, string?> { ["ConnectionStrings:Keytography"] = first.ConnectionString });
        using var afterRestart = restarted.CreateClient();
        await ForgotAsync(afterRestart, "ana@example.com");

        Assert.Empty(restarted.EmailSender.SentEmails);
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, (await TokensAsync(first, "ana@example.com", UserTokenPurpose.PasswordReset)).Count);
    }

    // --- Concorrencia (invariantes 5 e 6) ---------------------------------------------------------------------------

    [Fact]
    public async Task Simultaneous_resends_never_pass_the_ceiling_and_leave_exactly_one_valid_token()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");

        var responses = await Task.WhenAll(Enumerable.Range(0, 16).Select(_ => ResendAsync(client, "ana@example.com")));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        var tokens = await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification);
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, tokens.Count);
        var valid = Assert.Single(tokens, t => t.IsValid(DateTimeOffset.UtcNow));
        Assert.Equal(EmailTokenIssuer.CeilingPerHour, EmailsTo(factory, "ana@example.com", AuthEmailTemplates.VerificationSubject));
        Assert.Contains(factory.EmailSender.SentEmails, e => e.Body.Contains(valid.Token));
    }

    // --- Resposta independe da entrega (invariante 2) ---------------------------------------------------------------

    private sealed class BlockedSender : IEmailSender, IDisposable
    {
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _attempts;

        public int Attempts => Volatile.Read(ref _attempts);

        public async Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref _attempts);
            await _release.Task;
        }

        public void Dispose() => _release.TrySetResult();
    }

    private sealed class FailingSender : IEmailSender
    {
        public int Attempts;

        public Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref Attempts);
            throw new InvalidOperationException($"{Secret} {toEmail} {body}");
        }
    }

    /// <summary>Usa a fila real e o consumidor em segundo plano, com o remetente informado no lugar do falso.</summary>
    private static ApiFactory QueueFactory(IEmailSender sender, Action<IServiceCollection>? more = null) =>
        new(new Dictionary<string, string?>(), configureServices: services =>
        {
            services.RemoveAll<IEmailSender>();
            services.AddSingleton(sender);
            services.RemoveAll<IEmailOutbox>();
            services.AddSingleton<IEmailOutbox>(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
            services.RemoveAll<EmailDeliveryOptions>();
            services.AddSingleton(new EmailDeliveryOptions { Delay = (_, _) => Task.CompletedTask });
            more?.Invoke(services);
        });

    private static async Task<string[]> AllFlowsAsync(HttpClient client)
    {
        var timeout = TimeSpan.FromSeconds(10);
        var register = await RegisterAsync(client, "ana", "ana@example.com").WaitAsync(timeout);
        var forgot = await ForgotAsync(client, "ana@example.com").WaitAsync(timeout);
        var resend = await ResendAsync(client, "ana@example.com").WaitAsync(timeout);
        return
        [
            (int)register.StatusCode + " " + (await register.Content.ReadAsStringAsync()).Replace("\"id\"", "\"id\""),
            await SnapshotAsync(forgot),
            await SnapshotAsync(resend)
        ];
    }

    [Fact]
    public async Task Responses_do_not_wait_for_a_blocked_provider_and_are_the_same_as_with_a_working_one()
    {
        using var blocked = new BlockedSender();
        using var slow = QueueFactory(blocked);
        using var fast = new ApiFactory();

        try
        {
            var slowClient = slow.CreateClient();
            var fastClient = fast.CreateClient();
            var blockedResponses = await AllFlowsAsync(slowClient);
            var workingResponses = await AllFlowsAsync(fastClient);

            Assert.StartsWith("201", blockedResponses[0]);
            Assert.Equal(workingResponses[1], blockedResponses[1]);
            Assert.Equal(workingResponses[2], blockedResponses[2]);
            Assert.True(blocked.Attempts >= 1, "O consumidor em segundo plano deveria ter tentado entregar.");
        }
        finally
        {
            // Solta o envio bloqueado antes de a fabrica ser descartada; senao o desligamento espera o prazo do host.
            blocked.Dispose();
        }
    }

    [Fact]
    public async Task A_failing_provider_changes_no_response_and_does_not_undo_the_registration()
    {
        var failing = new FailingSender();
        using var broken = QueueFactory(failing);
        using var fast = new ApiFactory();

        var brokenClient = broken.CreateClient();
        var brokenResponses = await AllFlowsAsync(brokenClient);
        var workingResponses = await AllFlowsAsync(fast.CreateClient());

        Assert.StartsWith("201", brokenResponses[0]);
        Assert.Equal(workingResponses[1], brokenResponses[1]);
        Assert.Equal(workingResponses[2], brokenResponses[2]);
        Assert.NotEmpty(await TokensAsync(broken, "ana@example.com", UserTokenPurpose.EmailVerification));
        using var scope = broken.Services.CreateScope();
        Assert.True(await scope.ServiceProvider.GetRequiredService<KeytographyDbContext>().Users.AnyAsync(u => u.Email == "ana@example.com"));
    }

    [Fact]
    public async Task The_real_outbox_never_throws_into_the_request_even_when_the_queue_is_full()
    {
        using var blocked = new BlockedSender();
        using var factory = QueueFactory(blocked, services =>
        {
            services.RemoveAll<EmailDeliveryOptions>();
            services.AddSingleton(new EmailDeliveryOptions { Capacity = 1 });
        });
        try
        {
            var client = factory.CreateClient();
            await RegisterAsync(client, "ana", "ana@example.com");

            var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => ResendAsync(client, "ana@example.com")))
                .WaitAsync(TimeSpan.FromSeconds(10));

            Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        }
        finally
        {
            blocked.Dispose();
        }
    }

    // --- Nada sensivel no log (invariante 1) ------------------------------------------------------------------------

    private sealed class CapturingLoggerProvider : ILoggerProvider
    {
        public ConcurrentQueue<string> Lines { get; } = new();

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(this);

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(CapturingLoggerProvider owner) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                owner.Lines.Enqueue($"{logLevel}: {formatter(state, exception)} {exception}");
        }
    }

    private sealed class ExplodingTransport : ISmtpTransport
    {
        public int Attempts;

        public Task SendAsync(MimeMessage message, SmtpConnectionSettings settings, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref Attempts);
            // Como o MailKit: a mensagem da excecao traz a resposta do servidor, com o endereco, e aqui tambem o token e a senha.
            throw new IOException($"550 {Secret} {message.To} {(message.Body as TextPart)?.Text} {settings.Password}");
        }
    }

    [Fact]
    public async Task Production_logs_never_contain_the_token_the_address_the_smtp_password_or_the_exception_text()
    {
        var logs = new CapturingLoggerProvider();
        var transport = new ExplodingTransport();
        using var factory = new ApiFactory(
            ProductionHardeningTests.ValidConfiguration(),
            "Production",
            services =>
            {
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender>(provider => ActivatorUtilities.CreateInstance<SmtpEmailSender>(provider));
                services.RemoveAll<ISmtpTransport>();
                services.AddSingleton<ISmtpTransport>(transport);
                services.RemoveAll<IEmailOutbox>();
                services.AddSingleton<IEmailOutbox>(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
                services.RemoveAll<EmailDeliveryOptions>();
                services.AddSingleton(new EmailDeliveryOptions { MaxAttempts = 2, Delay = (_, _) => Task.CompletedTask });
                services.AddSingleton<ILoggerProvider>(logs);
            });
        var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");
        await ForgotAsync(client, "ana@example.com");

        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (logs.Lines.Count(l => l.Contains("descartado")) < 2)
        {
            Assert.True(DateTime.UtcNow < deadline, "As entregas deveriam ter sido tentadas e descartadas.");
            await Task.Delay(20);
        }

        var all = string.Join("\n", logs.Lines);
        var verification = Assert.Single(await TokensAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification));
        var reset = Assert.Single(await TokensAsync(factory, "ana@example.com", UserTokenPurpose.PasswordReset));
        Assert.Equal(4, transport.Attempts);
        Assert.DoesNotContain(verification.Token, all);
        Assert.DoesNotContain(reset.Token, all);
        Assert.DoesNotContain("ana@example.com", all);
        Assert.DoesNotContain("smtp-senha-de-teste-0123", all);
        Assert.DoesNotContain(Secret, all);
        Assert.DoesNotContain("Para confirmar seu e-mail", all);
        Assert.DoesNotContain("Para redefinir sua senha", all);
    }
}
