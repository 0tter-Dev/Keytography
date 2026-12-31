using System.Net;

namespace Keytography.Api.Production;

/// <summary>
/// Topologia do proxy reverso declarada pela configuracao (<c>Proxy:KnownNetworks</c> e <c>Proxy:Direct</c>).
/// Cabecalhos <c>X-Forwarded-*</c> so sao honrados de quem estiver em <see cref="KnownNetworks"/>.
/// </summary>
public sealed record ProxySettings(bool Direct, IReadOnlyList<IPNetwork> KnownNetworks, IReadOnlyList<string> Errors)
{
    public static ProxySettings Read(IConfiguration configuration)
    {
        var errors = new List<string>();

        var direct = false;
        var directValue = configuration["Proxy:Direct"];
        if (!string.IsNullOrWhiteSpace(directValue) && !bool.TryParse(directValue, out direct))
        {
            errors.Add("Proxy:Direct: valor inválido (use true ou false).");
        }

        var networks = new List<IPNetwork>();
        var index = 0;
        foreach (var child in configuration.GetSection("Proxy:KnownNetworks").GetChildren())
        {
            // Nunca ecoa o valor: so a posicao do item.
            if (string.IsNullOrWhiteSpace(child.Value))
            {
                errors.Add($"Proxy:KnownNetworks: o item {index} está vazio.");
            }
            else if (!IPNetwork.TryParse(child.Value.Trim(), out var network))
            {
                errors.Add($"Proxy:KnownNetworks: o item {index} não é uma rede CIDR válida.");
            }
            else if (network.PrefixLength == 0)
            {
                errors.Add($"Proxy:KnownNetworks: o item {index} abrange a internet inteira (prefixo /0); declare só a rede do proxy.");
            }
            else
            {
                networks.Add(network);
            }

            index++;
        }

        return new ProxySettings(direct, networks, errors);
    }

    public void ThrowIfInvalid()
    {
        if (Errors.Count > 0)
        {
            throw new InvalidOperationException("Configuração do proxy inválida:" + Environment.NewLine + string.Join(Environment.NewLine, Errors));
        }
    }
}

public static class TrustedForwardedHeaders
{
    /// <summary>
    /// <c>UseForwardedHeaders</c> restrito a <c>Proxy:KnownNetworks</c>. O framework trata uma conexao
    /// <b>sem endereco remoto</b> (socket Unix, servidor de teste) como confiavel e honra os cabecalhos;
    /// aqui eles sao descartados nesse caso, para a garantia valer qualquer que seja o transporte.
    /// </summary>
    public static IApplicationBuilder UseTrustedForwardedHeaders(this IApplicationBuilder app)
    {
        app.Use((context, next) =>
        {
            if (context.Connection.RemoteIpAddress is null)
            {
                context.Request.Headers.Remove("X-Forwarded-For");
                context.Request.Headers.Remove("X-Forwarded-Proto");
            }

            return next(context);
        });

        return app.UseForwardedHeaders();
    }
}
