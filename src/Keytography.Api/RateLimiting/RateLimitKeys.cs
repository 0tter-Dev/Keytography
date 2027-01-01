using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Sockets;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace Keytography.Api.RateLimiting;

/// <summary>Chaves de particao do limitador: nunca dependem de a conta existir nem de a senha estar certa.</summary>
public static class RateLimitKeys
{
    /// <summary>
    /// Endereco do cliente como a configuracao de proxy do 022 o entrega. IPv4 mapeado em IPv6 vira IPv4 e
    /// IPv6 e agrupado pelos 64 bits da rede (quem tem um /64 troca de endereco a vontade). Uma conexao
    /// <b>sem endereco remoto</b> cai em uma particao unica: o limite vale, nunca e pulado.
    /// </summary>
    public static string Address(HttpContext context)
    {
        var address = context.Connection.RemoteIpAddress;
        if (address is null)
        {
            return "addr:none";
        }

        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily != AddressFamily.InterNetworkV6)
        {
            return "addr:v4:" + address;
        }

        Span<byte> bytes = stackalloc byte[16];
        address.TryWriteBytes(bytes, out _);
        return "addr:v6:" + Convert.ToHexString(bytes[..8]);
    }

    /// <summary>Usuario autenticado; sem token valido cai no endereco (a autorizacao recusa o pedido depois).</summary>
    public static string User(HttpContext context)
    {
        var subject = context.User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return string.IsNullOrEmpty(subject) ? "anon:" + Address(context) : "user:" + subject;
    }

    /// <summary>
    /// Identificador informado (login ou e-mail) reduzido a um hash de tamanho fixo: aparado, normalizado
    /// (Unicode NFKC) e em minusculas. Variacoes que se agrupam so deixam o limite mais estrito, nunca mais frouxo.
    /// </summary>
    public static string Identifier(string? value)
    {
        var text = (value ?? string.Empty).Trim();
        try
        {
            text = text.Normalize(NormalizationForm.FormKC);
        }
        catch (ArgumentException)
        {
            // Texto com par substituto invalido: segue como esta (o hash continua de tamanho fixo).
        }

        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(text.ToLowerInvariant()));
        return Convert.ToHexString(hash.AsSpan(0, 16));
    }
}
