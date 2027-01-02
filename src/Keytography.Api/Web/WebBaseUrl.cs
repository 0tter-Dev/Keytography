using Keytography.Api.Auth;
using Keytography.Api.Email;

namespace Keytography.Api.Web;

/// <summary>
/// Origem da interface web usada nos links dos e-mails (<c>Web:BaseUrl</c>, keytography-025, ADR-0011).
/// E a <b>unica</b> fonte do dominio do link: nunca <c>Host</c>, <c>Origin</c> nem <c>X-Forwarded-Host</c> da requisicao.
/// As mensagens de erro nomeiam a chave e o motivo, <b>nunca</b> o valor (mesmo padrao do 022 e do 024).
/// </summary>
public static class WebBaseUrl
{
    public const string Key = "Web:BaseUrl";

    /// <summary>Padrao fora de Production: o servidor de desenvolvimento do Vite (o mesmo padrao do CORS).</summary>
    public const string DevelopmentDefault = "http://localhost:5173";

    /// <summary>
    /// Origem normalizada (esquema e host em minusculas, sem barra final nem porta padrao) de um valor valido, ou
    /// <c>null</c> se ele nao for uma origem absoluta <c>http</c>/<c>https</c> so com esquema, host e porta (sem
    /// caminho, consulta, fragmento, credenciais, espaco nem caractere de controle).
    /// </summary>
    public static string? TryNormalize(string? value, out Uri? uri)
    {
        uri = null;
        if (string.IsNullOrEmpty(value)
            || value.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || c is '?' or '#' or '@' or '\\'))
        {
            return null;
        }

        if (!Uri.TryCreate(value, UriKind.Absolute, out var parsed)
            || (parsed.Scheme != Uri.UriSchemeHttp && parsed.Scheme != Uri.UriSchemeHttps)
            || string.IsNullOrEmpty(parsed.Host)
            || !string.IsNullOrEmpty(parsed.UserInfo)
            || parsed.PathAndQuery != "/")
        {
            return null;
        }

        uri = parsed;
        return parsed.GetLeftPart(UriPartial.Authority);
    }

    /// <summary>A origem usada nos links: a configurada (normalizada) ou, ausente, o padrao de desenvolvimento.</summary>
    public static string Resolve(IConfiguration configuration)
    {
        var configured = configuration[Key];
        return string.IsNullOrEmpty(configured) ? DevelopmentDefault : TryNormalize(configured, out _) ?? DevelopmentDefault;
    }

    public static void Validate(IConfiguration configuration, bool production, List<string> errors)
    {
        var value = configuration[Key];
        if (string.IsNullOrEmpty(value))
        {
            if (production)
            {
                errors.Add($"{Key}: ausente (Production exige a origem https da interface, usada nos links dos e-mails).");
            }

            return;
        }

        var normalized = TryNormalize(value, out var uri);
        if (normalized is null || uri is null)
        {
            errors.Add($"{Key}: precisa ser uma origem absoluta (esquema, host e porta opcional), sem caminho, consulta, fragmento, usuário nem espaço.");
            return;
        }

        if (production)
        {
            if (uri.Scheme != Uri.UriSchemeHttps)
            {
                errors.Add($"{Key}: Production exige uma origem https.");
            }

            var matchesCors = AllowedOrigins.Resolve(configuration)
                .Select(origin => TryNormalize(origin, out _))
                .Any(origin => origin is not null && string.Equals(origin, normalized, StringComparison.Ordinal));
            if (!matchesCors)
            {
                errors.Add($"{Key}: precisa ser igual a um item de Cors:AllowedOrigins.");
            }

            return;
        }

        if (uri.Scheme == Uri.UriSchemeHttp && !EmailConfigurationValidator.IsLoopback(uri.DnsSafeHost))
        {
            errors.Add($"{Key}: http só é aceito em host de loopback (localhost, 127.0.0.1 ou [::1]).");
        }
    }

    public static void ThrowIfInvalid(IConfiguration configuration, bool production)
    {
        var errors = new List<string>();
        Validate(configuration, production, errors);
        if (errors.Count > 0)
        {
            throw new InvalidOperationException(
                "Configuração de Web inválida (a API não sobe):" + Environment.NewLine + string.Join(Environment.NewLine, errors));
        }
    }
}
