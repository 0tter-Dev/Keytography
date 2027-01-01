using MailKit.Security;
using MimeKit;

namespace Keytography.Infrastructure.Email;

/// <summary>Costura de transporte do SMTP (keytography-024): os testes trocam o MailKit por um transporte falso, sem rede.</summary>
public interface ISmtpTransport
{
    Task SendAsync(MimeMessage message, SmtpConnectionSettings settings, CancellationToken cancellationToken);
}

/// <summary>Dados de conexao. Nao e um <c>record</c> para que <c>ToString()</c> nunca imprima a senha.</summary>
public sealed class SmtpConnectionSettings
{
    public required string Host { get; init; }

    public required int Port { get; init; }

    public required SecureSocketOptions Security { get; init; }

    public string? Username { get; init; }

    public string? Password { get; init; }

    public required TimeSpan Timeout { get; init; }

    public override string ToString() => "SmtpConnectionSettings";
}
