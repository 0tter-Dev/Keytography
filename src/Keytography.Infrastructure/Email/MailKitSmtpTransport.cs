using MailKit;
using MailKit.Net.Smtp;
using MimeKit;

namespace Keytography.Infrastructure.Email;

/// <summary>
/// Transporte real (MailKit). Uma conexao por mensagem. Deliberadamente: sem <c>ProtocolLogger</c> (registra
/// credenciais e corpo) e sem tocar em <c>ServerCertificateValidationCallback</c> nem em <c>CheckCertificateRevocation</c>
/// (a validacao estrita do certificado e o padrao do MailKit e nao pode ser desligada por configuracao).
/// </summary>
public sealed class MailKitSmtpTransport : ISmtpTransport
{
    public async Task SendAsync(MimeMessage message, SmtpConnectionSettings settings, CancellationToken cancellationToken)
    {
        using var client = new SmtpClient
        {
            Timeout = (int)settings.Timeout.TotalMilliseconds
        };

        await client.ConnectAsync(settings.Host, settings.Port, settings.Security, cancellationToken);

        if (!string.IsNullOrEmpty(settings.Username))
        {
            await client.AuthenticateAsync(settings.Username, settings.Password ?? string.Empty, cancellationToken);
        }

        await client.SendAsync(message, cancellationToken);
        await client.DisconnectAsync(true, cancellationToken);
    }
}
