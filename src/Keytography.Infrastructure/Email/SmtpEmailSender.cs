using Keytography.Domain;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using MimeKit.Utils;

namespace Keytography.Infrastructure.Email;

/// <summary>
/// Remetente SMTP (keytography-024). Recusa, antes de montar a mensagem, qualquer destinatario que nao seja um unico
/// endereco simples; o assunto e fixo (nada do usuario em cabecalho); so texto simples. Converte toda falha em
/// <see cref="EmailSendException"/> sem guardar a excecao original (a mensagem do MailKit traz a resposta do servidor).
/// </summary>
public sealed class SmtpEmailSender : IEmailSender
{
    private readonly IOptions<EmailOptions> _options;
    private readonly ISmtpTransport _transport;
    private readonly TimeProvider _time;

    public SmtpEmailSender(IOptions<EmailOptions> options, ISmtpTransport transport, TimeProvider time)
    {
        _options = options;
        _transport = transport;
        _time = time;
    }

    public async Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default)
    {
        var message = BuildMessage(toEmail, subject, body);
        var settings = ReadSettings();

        try
        {
            await _transport.SendAsync(message, settings, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (EmailSendException)
        {
            throw;
        }
        catch (Exception exception)
        {
            throw new EmailSendException(IsPermanent(exception), exception.GetType().Name);
        }
    }

    /// <summary>Resposta definitiva do servidor (5xx, inclusive autenticacao e destinatario recusado): repetir nao adianta.</summary>
    internal static bool IsPermanent(Exception exception) =>
        exception is AuthenticationException
        || (exception is SmtpCommandException command && (int)command.StatusCode >= 500);

    internal static SecureSocketOptions ToSecureSocketOptions(string security) => security switch
    {
        "StartTls" => SecureSocketOptions.StartTls,
        "SslOnConnect" => SecureSocketOptions.SslOnConnect,
        "None" => SecureSocketOptions.None,
        // Nunca Auto nem StartTlsWhenAvailable: cairiam para texto puro sem avisar.
        _ => throw new EmailSendException(permanent: true, "InvalidSecurity")
    };

    private MimeMessage BuildMessage(string toEmail, string subject, string body)
    {
        if (!EmailAddressValidator.IsValid(toEmail)
            || !MailboxAddress.TryParse(toEmail, out var recipient)
            || !string.Equals(recipient.Address, toEmail, StringComparison.Ordinal))
        {
            throw new EmailSendException(permanent: true, "InvalidRecipient");
        }

        // O assunto e fixo (vem do codigo); ainda assim nenhum caractere de controle chega a um cabecalho.
        if (subject.Any(char.IsControl))
        {
            throw new EmailSendException(permanent: true, "InvalidSubject");
        }

        var from = _options.Value.From;
        var fromAddress = from.Address;
        if (fromAddress is null || !EmailAddressValidator.IsValid(fromAddress))
        {
            throw new EmailSendException(permanent: true, "InvalidSender");
        }

        var message = new MimeMessage
        {
            Subject = subject,
            Date = _time.GetUtcNow(),
            Body = new TextPart("plain") { Text = body }
        };
        message.From.Add(new MailboxAddress(from.Name, fromAddress));
        message.To.Add(recipient);
        message.MessageId = MimeUtils.GenerateMessageId(fromAddress[(fromAddress.IndexOf('@') + 1)..]);
        return message;
    }

    private SmtpConnectionSettings ReadSettings()
    {
        var smtp = _options.Value.Smtp;
        if (string.IsNullOrWhiteSpace(smtp.Host))
        {
            throw new EmailSendException(permanent: true, "InvalidConfiguration");
        }

        return new SmtpConnectionSettings
        {
            Host = smtp.Host,
            Port = smtp.Port,
            Security = ToSecureSocketOptions(smtp.Security),
            Username = smtp.Username,
            Password = smtp.Password,
            Timeout = EmailDeliveryOptions.DefaultAttemptTimeout
        };
    }
}
