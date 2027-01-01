using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;

namespace Keytography.Tests.TestSupport;

/// <summary>Configuracao do limite de tentativas nos testes (keytography-023).</summary>
public static class RateLimitSettings
{
    public static readonly string[] PolicyNames =
    [
        "Login", "Register", "ForgotPassword", "VerifyEmail", "ResetPassword",
        "LoginIdentifier", "ForgotPasswordIdentifier", "ChangePassword",
        "ResendVerification", "ResendVerificationIdentifier"
    ];

    /// <summary>Todas as politicas no teto aceito (1000 por hora): o limitador segue ligado, so que folgado.</summary>
    public static Dictionary<string, string?> HighCeilings()
    {
        var settings = new Dictionary<string, string?>();
        foreach (var name in PolicyNames)
        {
            settings[$"RateLimiting:{name}:PermitLimit"] = "1000";
            settings[$"RateLimiting:{name}:WindowSeconds"] = "3600";
        }

        return settings;
    }

    public static (string Key, string Value)[] Policy(string name, int permitLimit, int windowSeconds = 60) =>
    [
        ($"RateLimiting:{name}:PermitLimit", permitLimit.ToString()),
        ($"RateLimiting:{name}:WindowSeconds", windowSeconds.ToString())
    ];
}

/// <summary>O servidor de teste nao tem endereco remoto: o teste o informa pelo cabecalho X-Test-Remote-Ip.</summary>
public sealed class FakeRemoteIpStartupFilter : IStartupFilter
{
    public const string Header = "X-Test-Remote-Ip";

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) =>
        app =>
        {
            app.Use((context, nextMiddleware) =>
            {
                if (context.Request.Headers.TryGetValue(Header, out var ip))
                {
                    context.Connection.RemoteIpAddress = IPAddress.Parse(ip.ToString());
                }

                return nextMiddleware(context);
            });
            next(app);
        };

    public static Action<IServiceCollection> Register => services =>
        services.AddSingleton<IStartupFilter, FakeRemoteIpStartupFilter>();
}
