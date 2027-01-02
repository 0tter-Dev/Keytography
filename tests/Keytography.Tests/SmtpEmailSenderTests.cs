using System.Net.Sockets;
using Keytography.Domain;
using Keytography.Infrastructure.Email;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace Keytography.Tests;

/// <summary>keytography-024: o remetente SMTP monta a mensagem certa, recusa o que e hostil e nao carrega a excecao do MailKit.</summary>
public class SmtpEmailSenderTests
{
    private const string Secret = "SEGREDO-DA-EXCECAO";
    private const string Token = "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90";

    private sealed class RecordingTransport : ISmtpTransport
    {
        public List<(MimeMessage Message, SmtpConnectionSettings Settings)> Sent { get; } = [];

        public Exception? Failure { get; set; }

        public Task SendAsync(MimeMessage message, SmtpConnectionSettings settings, CancellationToken cancellationToken)
        {
            Sent.Add((message, settings));
            return Failure is null ? Task.CompletedTask : Task.FromException(Failure);
        }
    }

    private static SmtpEmailSender Sender(RecordingTransport transport, Action<EmailOptions>? mutate = null)
    {
        var options = new EmailOptions
        {
            Provider = "Smtp",
            Smtp = new SmtpOptions
            {
                Host = "smtp.example.test",
                Port = 587,
                Security = "StartTls",
                Username = "smtp-user",
                Password = "smtp-password-de-teste"
            },
            From = new FromOptions { Address = "no-reply@example.test", Name = "Keytography" }
        };
        mutate?.Invoke(options);
        return new SmtpEmailSender(Options.Create(options), transport, TimeProvider.System);
    }

    private static Task SendAsync(SmtpEmailSender sender, string to = "ana@example.com", string subject = "Confirme seu e-mail - Keytography") =>
        sender.SendAsync(to, subject, $"Use o token a seguir:\r\n\r\n{Token}");

    [Theory]
    [InlineData(UserTokenPurpose.EmailVerification, "/verify-email")]
    [InlineData(UserTokenPurpose.PasswordReset, "/reset-password")]
    public async Task The_link_and_the_token_survive_the_mime_encoding_intact(UserTokenPurpose purpose, string path)
    {
        // keytography-025: a linha do link passa de 78 caracteres, entao o MimeKit recodifica o corpo; depois de
        // serializar e decodificar, o link e o token precisam chegar exatamente como foram escritos.
        var transport = new RecordingTransport();
        var message = Keytography.Api.Auth.AuthEmailTemplates.Create(
            "ana@example.com", purpose, Token, lifetimeHours: 24, webBaseUrl: "https://app.example.test");

        await Sender(transport).SendAsync(message.ToEmail, message.Subject, message.Body);

        var (sent, _) = Assert.Single(transport.Sent);
        using var stream = new MemoryStream();
        sent.WriteTo(stream);
        stream.Position = 0;
        var decoded = Assert.IsType<TextPart>(MimeMessage.Load(stream).Body).Text.Replace("\r\n", "\n");
        var link = $"https://app.example.test{path}#token={Token}";
        Assert.True(link.Length > 78);
        Assert.Contains($"\n\n{link}\n\n", decoded);
        Assert.Contains($"\n\n{Token}\n\n", decoded);
    }

    [Fact]
    public async Task It_delivers_one_plain_text_message_to_the_stored_address()
    {
        var transport = new RecordingTransport();

        await SendAsync(Sender(transport));

        var (message, settings) = Assert.Single(transport.Sent);
        var recipient = Assert.IsType<MailboxAddress>(Assert.Single(message.To));
        Assert.Equal("ana@example.com", recipient.Address);
        Assert.Empty(message.Cc);
        Assert.Empty(message.Bcc);
        var from = Assert.IsType<MailboxAddress>(Assert.Single(message.From));
        Assert.Equal(("no-reply@example.test", "Keytography"), (from.Address, from.Name));
        Assert.Equal("Confirme seu e-mail - Keytography", message.Subject);
        Assert.EndsWith("@example.test", message.MessageId);
        var body = Assert.IsType<TextPart>(message.Body);
        Assert.True(body.IsPlain);
        Assert.Contains(Token, body.Text);
        Assert.Equal(("smtp.example.test", 587), (settings.Host, settings.Port));
        Assert.Equal(SecureSocketOptions.StartTls, settings.Security);
        Assert.Equal(TimeSpan.FromSeconds(30), settings.Timeout);
    }

    public static TheoryData<string> HostileRecipients() => new()
    {
        "ana@example.com\r\nBcc: vitima@example.com",
        "ana@example.com, outra@example.com",
        "Ana Silva <ana@example.com>",
        "ana @example.com",
        "sem-arroba",
        "ana@example",
        "",
        "ana@example.com\nSubject: injetado"
    };

    [Theory]
    [MemberData(nameof(HostileRecipients))]
    public async Task A_recipient_that_is_not_a_single_plain_address_never_becomes_a_message(string recipient)
    {
        var transport = new RecordingTransport();

        var failure = await Assert.ThrowsAsync<EmailSendException>(() => SendAsync(Sender(transport), recipient));

        Assert.True(failure.Permanent);
        Assert.Equal("InvalidRecipient", failure.FailureKind);
        Assert.Empty(transport.Sent);
    }

    [Fact]
    public async Task A_subject_with_a_control_character_never_becomes_a_message()
    {
        var transport = new RecordingTransport();

        var failure = await Assert.ThrowsAsync<EmailSendException>(
            () => SendAsync(Sender(transport), subject: "Assunto\r\nBcc: vitima@example.com"));

        Assert.True(failure.Permanent);
        Assert.Empty(transport.Sent);
    }

    [Fact]
    public async Task A_hostile_sender_name_cannot_inject_a_header()
    {
        var transport = new RecordingTransport();

        await SendAsync(Sender(transport, o => o.From.Name = "Keytography\r\nBcc: vitima@example.com"));

        var (message, _) = Assert.Single(transport.Sent);
        Assert.False(message.Headers.Contains(HeaderId.Bcc));
        Assert.DoesNotContain("\r\nBcc:", message.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Segredo")]
    public async Task An_invalid_sender_address_never_becomes_a_message(string? address)
    {
        var transport = new RecordingTransport();

        var failure = await Assert.ThrowsAsync<EmailSendException>(
            () => SendAsync(Sender(transport, o => o.From.Address = address)));

        Assert.Equal("InvalidSender", failure.FailureKind);
        Assert.Empty(transport.Sent);
    }

    public static TheoryData<Exception, bool> TransportFailures() => new()
    {
        { new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, $"550 {Secret} ana@example.com"), true },
        { new SmtpCommandException(SmtpErrorCode.UnexpectedStatusCode, SmtpStatusCode.AuthenticationRequired, Secret), true },
        { new AuthenticationException(Secret), true },
        { new SmtpCommandException(SmtpErrorCode.UnexpectedStatusCode, SmtpStatusCode.ErrorInProcessing, $"451 {Secret}"), false },
        { new IOException(Secret), false },
        { new SocketException(), false },
        { new TimeoutException(Secret), false },
        { new InvalidOperationException(Secret), false }
    };

    [Theory]
    [MemberData(nameof(TransportFailures))]
    public async Task A_transport_failure_becomes_a_classified_exception_that_does_not_carry_the_original(Exception cause, bool permanent)
    {
        var transport = new RecordingTransport { Failure = cause };

        var failure = await Assert.ThrowsAsync<EmailSendException>(() => SendAsync(Sender(transport)));

        Assert.Equal(permanent, failure.Permanent);
        Assert.Equal(cause.GetType().Name, failure.FailureKind);
        Assert.Null(failure.InnerException);
        Assert.DoesNotContain(Secret, failure.ToString());
        Assert.DoesNotContain("ana@example.com", failure.ToString());
    }

    [Fact]
    public async Task Cancellation_is_not_turned_into_a_delivery_failure()
    {
        var transport = new RecordingTransport { Failure = new OperationCanceledException() };

        await Assert.ThrowsAsync<OperationCanceledException>(() => SendAsync(Sender(transport)));
    }

    [Theory]
    [InlineData("StartTls", SecureSocketOptions.StartTls)]
    [InlineData("SslOnConnect", SecureSocketOptions.SslOnConnect)]
    [InlineData("None", SecureSocketOptions.None)]
    public async Task The_configured_security_maps_to_exactly_that_option(string configured, SecureSocketOptions expected)
    {
        var transport = new RecordingTransport();

        await SendAsync(Sender(transport, o => o.Smtp.Security = configured));

        Assert.Equal(expected, Assert.Single(transport.Sent).Settings.Security);
    }

    [Theory]
    [InlineData("Auto")]
    [InlineData("StartTlsWhenAvailable")]
    [InlineData("starttls")]
    [InlineData("")]
    public async Task An_opportunistic_or_unknown_security_never_falls_back_to_plain_text(string configured)
    {
        var transport = new RecordingTransport();

        var failure = await Assert.ThrowsAsync<EmailSendException>(
            () => SendAsync(Sender(transport, o => o.Smtp.Security = configured)));

        Assert.True(failure.Permanent);
        Assert.Empty(transport.Sent);
    }

    [Fact]
    public async Task A_missing_host_is_a_permanent_configuration_failure()
    {
        var transport = new RecordingTransport();

        var failure = await Assert.ThrowsAsync<EmailSendException>(
            () => SendAsync(Sender(transport, o => o.Smtp.Host = null)));

        Assert.True(failure.Permanent);
        Assert.Empty(transport.Sent);
    }

    [Fact]
    public async Task The_connection_settings_never_print_the_password()
    {
        var transport = new RecordingTransport();
        await SendAsync(Sender(transport));

        var settings = Assert.Single(transport.Sent).Settings;

        Assert.DoesNotContain("smtp-password-de-teste", settings.ToString());
        Assert.DoesNotContain("smtp-user", settings.ToString());
    }

    [Fact]
    public void The_message_record_never_prints_the_address_or_the_body()
    {
        var message = EmailMessage.Create("ana@example.com", "Assunto", $"corpo com {Token}");

        Assert.DoesNotContain("ana@example.com", message.ToString());
        Assert.DoesNotContain(Token, message.ToString());
        Assert.Contains(message.Id.ToString(), message.ToString());
    }
}
