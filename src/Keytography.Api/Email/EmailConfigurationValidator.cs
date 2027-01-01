using System.Net;
using Keytography.Domain;
using Keytography.Infrastructure.Email;

namespace Keytography.Api.Email;

/// <summary>
/// Regras da secao <c>Email</c> da configuracao (keytography-024, ADR-0010). As mensagens nomeiam a chave e o motivo,
/// <b>nunca</b> o valor (a senha SMTP e o endereco do remetente nao podem vazar para o log de inicializacao).
/// Em Production o provedor tem de ser <c>Smtp</c>, com TLS e credenciais; fora dela o <c>Log</c> segue como padrao e
/// um SMTP local de captura (<c>Security=None</c>, so em loopback e sem usuario) e aceito.
/// </summary>
public static class EmailConfigurationValidator
{
    public const int MaxFromNameLength = 100;

    public static IReadOnlyList<string> Validate(IConfiguration configuration, bool production)
    {
        var errors = new List<string>();
        Validate(configuration, production, errors);
        return errors;
    }

    public static void Validate(IConfiguration configuration, bool production, List<string> errors)
    {
        var provider = configuration["Email:Provider"];
        if (string.IsNullOrEmpty(provider))
        {
            provider = production ? null : EmailOptions.LogProvider;
        }

        if (provider is not (EmailOptions.LogProvider or EmailOptions.SmtpProvider))
        {
            errors.Add(production
                ? "Email:Provider: Production exige o valor Smtp."
                : "Email:Provider: o valor deve ser Log ou Smtp.");
            return;
        }

        if (provider == EmailOptions.LogProvider)
        {
            if (production)
            {
                errors.Add("Email:Provider: Production exige o valor Smtp (o remetente de log grava o token).");
            }

            return;
        }

        ValidateSmtp(configuration, production, errors);
        ValidateFrom(configuration, errors);
    }

    public static void ThrowIfInvalid(IConfiguration configuration, bool production)
    {
        var errors = Validate(configuration, production);
        if (errors.Count > 0)
        {
            throw new InvalidOperationException(
                "Configuração de e-mail inválida (a API não sobe):" + Environment.NewLine + string.Join(Environment.NewLine, errors));
        }
    }

    private static void ValidateSmtp(IConfiguration configuration, bool production, List<string> errors)
    {
        var host = configuration["Email:Smtp:Host"];
        if (string.IsNullOrWhiteSpace(host))
        {
            errors.Add("Email:Smtp:Host: ausente.");
        }

        var port = configuration["Email:Smtp:Port"];
        if (!string.IsNullOrEmpty(port) && !(int.TryParse(port, out var number) && number is >= 1 and <= 65535))
        {
            errors.Add("Email:Smtp:Port: deve ser um número de 1 a 65535.");
        }

        var username = configuration["Email:Smtp:Username"];
        var password = configuration["Email:Smtp:Password"];
        var hasUsername = !string.IsNullOrEmpty(username);
        var hasPassword = !string.IsNullOrEmpty(password);

        var security = configuration["Email:Smtp:Security"];
        if (string.IsNullOrEmpty(security))
        {
            security = "StartTls";
        }

        switch (security)
        {
            case "StartTls":
            case "SslOnConnect":
                break;
            case "None" when !production:
                // So um SMTP local de captura (ex.: Mailpit): loopback e sem credencial.
                if (!IsLoopback(host) || hasUsername || hasPassword)
                {
                    errors.Add("Email:Smtp:Security: None só é aceito em host de loopback e sem usuário e senha.");
                }

                break;
            default:
                errors.Add(production
                    ? "Email:Smtp:Security: Production exige StartTls ou SslOnConnect."
                    : "Email:Smtp:Security: o valor deve ser StartTls, SslOnConnect ou (só em loopback) None.");
                break;
        }

        if (production)
        {
            if (!hasUsername)
            {
                errors.Add("Email:Smtp:Username: ausente.");
            }

            if (!hasPassword)
            {
                errors.Add("Email:Smtp:Password: ausente.");
            }
        }
        else if (hasUsername != hasPassword)
        {
            errors.Add("Email:Smtp:Username e Email:Smtp:Password: informe os dois ou nenhum.");
        }
    }

    private static void ValidateFrom(IConfiguration configuration, List<string> errors)
    {
        if (!EmailAddressValidator.IsValid(configuration["Email:From:Address"]))
        {
            errors.Add("Email:From:Address: ausente ou inválido.");
        }

        var name = configuration["Email:From:Name"];
        if (name is not null && (name.Length > MaxFromNameLength || name.Any(char.IsControl)))
        {
            errors.Add($"Email:From:Name: com mais de {MaxFromNameLength} caracteres ou com caractere de controle.");
        }
    }

    private static bool IsLoopback(string? host) =>
        !string.IsNullOrWhiteSpace(host)
        && (host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(host, out var address) && IPAddress.IsLoopback(address)));
}
