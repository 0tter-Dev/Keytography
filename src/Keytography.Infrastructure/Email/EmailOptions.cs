namespace Keytography.Infrastructure.Email;

/// <summary>Secao <c>Email</c> da configuracao (keytography-024). A senha SMTP so vem de segredo ou variavel de ambiente.</summary>
public sealed class EmailOptions
{
    public const string SectionName = "Email";
    public const string LogProvider = "Log";
    public const string SmtpProvider = "Smtp";

    public string Provider { get; set; } = LogProvider;

    public SmtpOptions Smtp { get; set; } = new();

    public FromOptions From { get; set; } = new();

    public bool UsesSmtp => string.Equals(Provider, SmtpProvider, StringComparison.Ordinal);
}

public sealed class SmtpOptions
{
    public string? Host { get; set; }

    public int Port { get; set; } = 587;

    /// <summary><c>StartTls</c> ou <c>SslOnConnect</c>; <c>None</c> so fora de Production, em loopback e sem usuario.</summary>
    public string Security { get; set; } = "StartTls";

    public string? Username { get; set; }

    public string? Password { get; set; }
}

public sealed class FromOptions
{
    public string? Address { get; set; }

    public string Name { get; set; } = "Keytography";
}
