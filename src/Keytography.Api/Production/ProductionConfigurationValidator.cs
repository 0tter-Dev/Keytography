using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.Sqlite;

using Keytography.Api.Email;
using Keytography.Api.Web;

namespace Keytography.Api.Production;

/// <summary>
/// Recusa subir em <c>Production</c> com uma configuracao de desenvolvimento ou insegura
/// (keytography-022, ADR-0009). As mensagens nomeiam a chave e o motivo, <b>nunca</b> o valor.
/// Qualquer excecao dentro de uma regra conta como falha de configuracao, nunca como "validado".
/// </summary>
public static class ProductionConfigurationValidator
{
    public const int MinJwtKeyBytes = 32;
    public const int MinRecoveryKeyBits = 2048;
    public const int MaxHstsDays = 730;

    public static IReadOnlyList<string> Validate(IConfiguration configuration)
    {
        var errors = new List<string>();

        Check(errors, "Jwt:Key", () => ValidateJwtKey(configuration, errors));
        Check(errors, "Recovery:PrivateKeyPem", () => ValidateRecoveryKey(configuration, errors));
        Check(errors, "ConnectionStrings:Keytography", () => ValidateConnectionString(configuration, errors));
        Check(errors, "Cors:AllowedOrigins", () => ValidateAllowedOrigins(configuration, errors));
        Check(errors, "AllowedHosts", () => ValidateAllowedHosts(configuration, errors));
        Check(errors, "Proxy", () => ValidateProxy(configuration, errors));
        Check(errors, "Hsts:MaxAgeDays", () => ValidateHsts(configuration, errors));
        Check(errors, "Email", () => EmailConfigurationValidator.Validate(configuration, production: true, errors));
        Check(errors, "Web:BaseUrl", () => WebBaseUrl.Validate(configuration, production: true, errors));

        return errors;
    }

    public static void ThrowIfInvalid(IConfiguration configuration)
    {
        var errors = Validate(configuration);
        if (errors.Count > 0)
        {
            throw new InvalidOperationException(
                "Configuração insegura para Production (a API não sobe):" + Environment.NewLine + string.Join(Environment.NewLine, errors));
        }
    }

    private static void Check(List<string> errors, string key, Action rule)
    {
        try
        {
            rule();
        }
        catch (Exception)
        {
            // A mensagem da excecao pode conter o valor: so a chave e registrada.
            errors.Add($"{key}: não foi possível validar.");
        }
    }

    private static void ValidateJwtKey(IConfiguration configuration, List<string> errors)
    {
        var key = configuration["Jwt:Key"];
        if (string.IsNullOrEmpty(key) || Encoding.UTF8.GetByteCount(key) < MinJwtKeyBytes)
        {
            errors.Add($"Jwt:Key: ausente ou com menos de {MinJwtKeyBytes} bytes.");
        }
    }

    private static void ValidateRecoveryKey(IConfiguration configuration, List<string> errors)
    {
        var pem = configuration["Recovery:PrivateKeyPem"];
        if (string.IsNullOrWhiteSpace(pem))
        {
            errors.Add("Recovery:PrivateKeyPem: ausente.");
            return;
        }

        using var rsa = RSA.Create();
        try
        {
            rsa.ImportFromPem(pem);
        }
        catch (Exception)
        {
            errors.Add("Recovery:PrivateKeyPem: não é uma chave RSA em PEM válida.");
            return;
        }

        try
        {
            // Um PEM so com a chave publica importa sem erro, e so falharia ao recuperar um cofre.
            rsa.ExportParameters(includePrivateParameters: true);
        }
        catch (CryptographicException)
        {
            errors.Add("Recovery:PrivateKeyPem: não contém a parte privada da chave.");
            return;
        }

        if (rsa.KeySize < MinRecoveryKeyBits)
        {
            errors.Add($"Recovery:PrivateKeyPem: a chave RSA tem menos de {MinRecoveryKeyBits} bits.");
        }
    }

    private static void ValidateConnectionString(IConfiguration configuration, List<string> errors)
    {
        var connectionString = configuration.GetConnectionString("Keytography");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            errors.Add("ConnectionStrings:Keytography: ausente.");
            return;
        }

        // O appsettings.json traz o padrao relativo (keytography.db): "explicita" = caminho absoluto.
        var dataSource = new SqliteConnectionStringBuilder(connectionString).DataSource;
        if (string.IsNullOrWhiteSpace(dataSource) || !Path.IsPathRooted(dataSource))
        {
            errors.Add("ConnectionStrings:Keytography: o Data Source precisa ser um caminho absoluto (o padrão relativo é de desenvolvimento).");
        }
    }

    private static void ValidateAllowedOrigins(IConfiguration configuration, List<string> errors)
    {
        var items = configuration.GetSection("Cors:AllowedOrigins").GetChildren().ToList();
        if (items.Count == 0)
        {
            errors.Add("Cors:AllowedOrigins: ausente (o padrão aponta para o servidor de desenvolvimento).");
            return;
        }

        for (var index = 0; index < items.Count; index++)
        {
            // Mesma normalizacao de AllowedOrigins.Resolve (sem barra final); nunca ecoa o valor.
            var origin = (items[index].Value ?? string.Empty).Trim().TrimEnd('/');
            var valid = origin.Length > 0
                && Uri.TryCreate(origin, UriKind.Absolute, out var uri)
                && uri.Scheme == Uri.UriSchemeHttps
                && string.IsNullOrEmpty(uri.UserInfo)
                && uri.PathAndQuery == "/"
                && string.IsNullOrEmpty(uri.Fragment);

            if (!valid)
            {
                errors.Add($"Cors:AllowedOrigins: o item {index} precisa ser uma origem https absoluta, sem curinga, caminho, consulta nem usuário.");
            }
        }
    }

    private static void ValidateAllowedHosts(IConfiguration configuration, List<string> errors)
    {
        var hosts = configuration["AllowedHosts"];
        var entries = (hosts ?? string.Empty).Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (entries.Length == 0 || entries.Contains("*"))
        {
            errors.Add("AllowedHosts: ausente ou \"*\"; declare os nomes de host da API.");
        }
    }

    private static void ValidateProxy(IConfiguration configuration, List<string> errors)
    {
        var proxy = ProxySettings.Read(configuration);
        errors.AddRange(proxy.Errors);

        if (proxy.Errors.Count == 0)
        {
            if (!proxy.Direct && proxy.KnownNetworks.Count == 0)
            {
                errors.Add("Proxy:KnownNetworks / Proxy:Direct: declare a rede do proxy (Proxy:KnownNetworks) ou que a API é exposta direto (Proxy:Direct=true).");
            }
            else if (proxy.Direct && proxy.KnownNetworks.Count > 0)
            {
                errors.Add("Proxy:KnownNetworks / Proxy:Direct: declare só um dos dois.");
            }
        }
    }

    private static void ValidateHsts(IConfiguration configuration, List<string> errors)
    {
        var value = configuration["Hsts:MaxAgeDays"];
        if (value is not null && (!int.TryParse(value, out var days) || days < 1 || days > MaxHstsDays))
        {
            errors.Add($"Hsts:MaxAgeDays: precisa ser um número de 1 a {MaxHstsDays}.");
        }
    }
}
