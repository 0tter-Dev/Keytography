using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Keytography.Api.Auth;
using Keytography.Domain;
using Keytography.Tests.TestSupport;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using static Keytography.Tests.TestSupport.SessionTestKit;

namespace Keytography.Tests;

/// <summary>keytography-022: a API em Production recusa configuracao insegura e se comporta atras de um proxy HTTPS.</summary>
public class ProductionHardeningTests
{
    private const string AppOrigin = "https://app.example.test";
    private const string ApiHost = "api.example.test";
    private const string Secret = "SEGREDO-NAO-PODE-APARECER";

    /// <summary>Configuracao valida de Production por cima da base do <see cref="ApiFactory"/> (chaves, banco absoluto).</summary>
    internal static Dictionary<string, string?> ValidConfiguration() => new()
    {
        ["Cors:AllowedOrigins:0"] = AppOrigin,
        ["AllowedHosts"] = $"localhost;{ApiHost}",
        ["Proxy:KnownNetworks:0"] = "10.0.0.0/8",
        // E-mail real (keytography-024): o ApiFactory troca o remetente por um falso, mas a configuracao precisa ser valida.
        ["Email:Provider"] = "Smtp",
        ["Email:Smtp:Host"] = "smtp.example.test",
        ["Email:Smtp:Port"] = "587",
        ["Email:Smtp:Security"] = "StartTls",
        ["Email:Smtp:Username"] = "smtp-user-de-teste",
        ["Email:Smtp:Password"] = "smtp-senha-de-teste-0123",
        ["Email:From:Address"] = "no-reply@example.test",
        ["Email:From:Name"] = "Keytography",
        // Origem da interface usada nos links dos e-mails (keytography-025): igual a um item de Cors:AllowedOrigins.
        ["Web:BaseUrl"] = AppOrigin
    };

    private static ApiFactory ProductionFactory(
        Action<Dictionary<string, string?>>? mutate = null,
        Action<IServiceCollection>? configureServices = null)
    {
        var configuration = ValidConfiguration();
        mutate?.Invoke(configuration);
        return new ApiFactory(configuration, "Production", configureServices);
    }

    private static string AllMessages(Exception exception)
    {
        var messages = new List<string>();
        for (var current = exception; current is not null; current = current.InnerException!)
        {
            messages.Add(current.Message);
            if (current.InnerException is null)
            {
                break;
            }
        }

        return string.Join(" | ", messages);
    }

    // --- Invariantes 1 e 2: configuracao insegura recusada, sem o valor na mensagem -----------------------------

    public static TheoryData<string, string, Action<Dictionary<string, string?>>> InsecureConfigurations()
    {
        string PublicOnlyPem()
        {
            using var rsa = RSA.Create(2048);
            return rsa.ExportSubjectPublicKeyInfoPem();
        }

        string ShortKeyPem()
        {
            using var rsa = RSA.Create(1024);
            return rsa.ExportRSAPrivateKeyPem();
        }

        return new()
        {
            { "jwt-ausente", "Jwt:Key", c => c["Jwt:Key"] = null },
            { "jwt-curta", "Jwt:Key", c => c["Jwt:Key"] = Secret[..10] },
            { "recuperacao-ausente", "Recovery:PrivateKeyPem", c => c["Recovery:PrivateKeyPem"] = null },
            { "recuperacao-invalida", "Recovery:PrivateKeyPem", c => c["Recovery:PrivateKeyPem"] = Secret },
            { "recuperacao-so-publica", "Recovery:PrivateKeyPem", c => c["Recovery:PrivateKeyPem"] = PublicOnlyPem() },
            { "recuperacao-curta", "Recovery:PrivateKeyPem", c => c["Recovery:PrivateKeyPem"] = ShortKeyPem() },
            { "conexao-relativa", "ConnectionStrings:Keytography", c => c["ConnectionStrings:Keytography"] = "Data Source=keytography.db" },
            { "conexao-ausente", "ConnectionStrings:Keytography", c => c["ConnectionStrings:Keytography"] = null },
            { "cors-ausente", "Cors:AllowedOrigins", c => c.Remove("Cors:AllowedOrigins:0") },
            { "cors-http", "Cors:AllowedOrigins", c => c["Cors:AllowedOrigins:0"] = "http://app.example.test" },
            { "cors-curinga", "Cors:AllowedOrigins", c => c["Cors:AllowedOrigins:0"] = "*" },
            { "cors-curinga-subdominio", "Cors:AllowedOrigins", c => c["Cors:AllowedOrigins:0"] = "https://*.example.test" },
            { "cors-caminho", "Cors:AllowedOrigins", c => c["Cors:AllowedOrigins:0"] = $"{AppOrigin}/{Secret}" },
            { "cors-item-vazio", "Cors:AllowedOrigins", c => c["Cors:AllowedOrigins:1"] = "" },
            { "hosts-curinga", "AllowedHosts", c => c["AllowedHosts"] = "*" },
            { "hosts-ausente", "AllowedHosts", c => c["AllowedHosts"] = null },
            { "proxy-nao-declarado", "Proxy:KnownNetworks / Proxy:Direct", c => c.Remove("Proxy:KnownNetworks:0") },
            { "proxy-os-dois", "Proxy:KnownNetworks / Proxy:Direct", c => c["Proxy:Direct"] = "true" },
            { "proxy-internet-inteira", "Proxy:KnownNetworks", c => c["Proxy:KnownNetworks:0"] = "0.0.0.0/0" },
            { "proxy-cidr-invalido", "Proxy:KnownNetworks", c => c["Proxy:KnownNetworks:0"] = Secret },
            { "proxy-item-vazio", "Proxy:KnownNetworks", c => c["Proxy:KnownNetworks:1"] = "" },
            { "hsts-fora-do-intervalo", "Hsts:MaxAgeDays", c => c["Hsts:MaxAgeDays"] = "0" },
            { "email-provedor-ausente", "Email:Provider", c => c.Remove("Email:Provider") },
            { "email-provedor-log", "Email:Provider", c => c["Email:Provider"] = "Log" },
            { "email-provedor-desconhecido", "Email:Provider", c => c["Email:Provider"] = "Sendmail" },
            { "email-host-ausente", "Email:Smtp:Host", c => c.Remove("Email:Smtp:Host") },
            { "email-porta-zero", "Email:Smtp:Port", c => c["Email:Smtp:Port"] = "0" },
            { "email-porta-invalida", "Email:Smtp:Port", c => c["Email:Smtp:Port"] = Secret },
            { "email-seguranca-none", "Email:Smtp:Security", c => c["Email:Smtp:Security"] = "None" },
            { "email-seguranca-auto", "Email:Smtp:Security", c => c["Email:Smtp:Security"] = "Auto" },
            { "email-seguranca-oportunista", "Email:Smtp:Security", c => c["Email:Smtp:Security"] = "StartTlsWhenAvailable" },
            { "email-seguranca-minuscula", "Email:Smtp:Security", c => c["Email:Smtp:Security"] = "starttls" },
            { "email-usuario-ausente", "Email:Smtp:Username", c => c.Remove("Email:Smtp:Username") },
            { "email-senha-ausente", "Email:Smtp:Password", c => c.Remove("Email:Smtp:Password") },
            { "email-remetente-ausente", "Email:From:Address", c => c.Remove("Email:From:Address") },
            { "email-remetente-invalido", "Email:From:Address", c => c["Email:From:Address"] = Secret },
            { "email-remetente-crlf", "Email:From:Address", c => c["Email:From:Address"] = $"a@example.test\r\nBcc: {Secret}@example.test" },
            { "email-nome-com-controle", "Email:From:Name", c => c["Email:From:Name"] = $"{Secret}\nBcc: x@example.test" },
            { "email-nome-longo", "Email:From:Name", c => c["Email:From:Name"] = new string('n', 101) },
            { "web-ausente", "Web:BaseUrl", c => c.Remove("Web:BaseUrl") },
            { "web-http", "Web:BaseUrl", c => c["Web:BaseUrl"] = "http://app.example.test" },
            { "web-fora-do-cors", "Web:BaseUrl", c => c["Web:BaseUrl"] = "https://outro.example.test" },
            { "web-caminho", "Web:BaseUrl", c => c["Web:BaseUrl"] = $"{AppOrigin}/{Secret}" },
            { "web-consulta", "Web:BaseUrl", c => c["Web:BaseUrl"] = $"{AppOrigin}?{Secret}" },
            { "web-fragmento", "Web:BaseUrl", c => c["Web:BaseUrl"] = $"{AppOrigin}#{Secret}" },
            { "web-usuario", "Web:BaseUrl", c => c["Web:BaseUrl"] = $"https://{Secret}@app.example.test" },
            { "web-relativo", "Web:BaseUrl", c => c["Web:BaseUrl"] = Secret }
        };
    }

    [Theory]
    [MemberData(nameof(InsecureConfigurations))]
    public void Production_refuses_to_start_with_an_insecure_configuration_naming_the_key_but_not_the_value(
        string caso, string expectedKey, Action<Dictionary<string, string?>> breakIt)
    {
        _ = caso;
        using var factory = ProductionFactory(breakIt);

        var exception = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        var message = AllMessages(exception);
        Assert.Contains(expectedKey, message);
        Assert.DoesNotContain(Secret, message);
    }

    [Fact]
    public async Task Production_starts_with_a_valid_configuration_and_the_unsafe_default_is_not_needed()
    {
        using var factory = ProductionFactory();
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Production_accepts_a_web_base_url_that_differs_from_the_cors_item_only_by_case_and_trailing_slash()
    {
        using var factory = ProductionFactory(c => c["Web:BaseUrl"] = "HTTPS://App.Example.test/");
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task Production_with_Proxy_Direct_starts()
    {
        using var factory = ProductionFactory(c =>
        {
            c.Remove("Proxy:KnownNetworks:0");
            c["Proxy:Direct"] = "true";
        });
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task Development_starts_without_any_production_configuration()
    {
        // Invariante 7: o fluxo local nao exige configuracao nova (padroes de desenvolvimento).
        using var factory = new ApiFactory(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Keytography"] = "Data Source=keytography-relativo.db"
        });
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public void A_malformed_proxy_network_fails_even_outside_Production()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Proxy:KnownNetworks:0"] = Secret });

        var exception = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        Assert.Contains("Proxy:KnownNetworks", AllMessages(exception));
        Assert.DoesNotContain(Secret, AllMessages(exception));
    }

    // --- Invariante 3: cookie de sessao sempre Secure em Production ------------------------------------------------

    [Fact]
    public async Task Production_refresh_cookie_is_Secure_even_over_plain_http_and_when_ForceSecureCookie_is_off()
    {
        using var factory = ProductionFactory(c => c["Sessions:ForceSecureCookie"] = "false");
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");

        var login = await kit.LoginAsync("ana");

        Assert.Contains("secure", login.SetCookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("httponly", login.SetCookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", login.SetCookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("path=/auth", login.SetCookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Production_logout_cookie_deletion_is_also_Secure()
    {
        using var factory = ProductionFactory();
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");
        var login = await kit.LoginAsync("ana");

        var response = await kit.SendAsync(HttpMethod.Post, "/auth/logout", refreshCookie: login.RefreshCookie);

        var (_, raw) = ReadRefreshCookie(response);
        Assert.NotNull(raw);
        Assert.Contains("secure", raw, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Development_refresh_cookie_over_plain_http_stays_without_Secure()
    {
        using var factory = new ApiFactory();
        var kit = new SessionTestKit(factory);
        await kit.RegisterAsync("ana", "ana@example.com");

        var login = await kit.LoginAsync("ana");

        Assert.DoesNotContain("secure", login.SetCookie, StringComparison.OrdinalIgnoreCase);
    }

    // --- Invariante 4: cabecalhos de proxy so de quem e declarado --------------------------------------------------

    private sealed class RequestObserver
    {
        public IPAddress? RemoteIp { get; set; }
        public string? Scheme { get; set; }
    }

    private static Action<IServiceCollection> ObserveRequests(RequestObserver observer) => services =>
    {
        FakeRemoteIpStartupFilter.Register(services);

        // A autenticacao roda em toda requisicao: ali se le o endereco e o esquema ja tratados pelo proxy.
        services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
        {
            var previous = options.Events.OnMessageReceived;
            options.Events.OnMessageReceived = async context =>
            {
                observer.RemoteIp = context.HttpContext.Connection.RemoteIpAddress;
                observer.Scheme = context.Request.Scheme;
                await previous(context);
            };
        });
    };

    private static HttpRequestMessage ForwardedRequest(string remoteIp, string path = "/health")
    {
        var request = new HttpRequestMessage(HttpMethod.Get, $"http://{ApiHost}{path}");
        request.Headers.Add("X-Test-Remote-Ip", remoteIp);
        request.Headers.Add("X-Forwarded-For", "203.0.113.9");
        request.Headers.Add("X-Forwarded-Proto", "https");
        return request;
    }

    [Fact]
    public async Task Forwarded_headers_from_a_declared_proxy_change_the_client_address_and_the_scheme()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(configureServices: ObserveRequests(observer));
        using var client = factory.CreateClient();

        var response = await client.SendAsync(ForwardedRequest("10.1.2.3"));

        Assert.Equal(IPAddress.Parse("203.0.113.9"), observer.RemoteIp);
        Assert.Equal("https", observer.Scheme);
        Assert.True(response.Headers.Contains("Strict-Transport-Security"));
    }

    [Fact]
    public async Task Forwarded_headers_from_outside_the_declared_network_are_ignored()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(configureServices: ObserveRequests(observer));
        using var client = factory.CreateClient();

        var response = await client.SendAsync(ForwardedRequest("198.51.100.20"));

        Assert.Equal(IPAddress.Parse("198.51.100.20"), observer.RemoteIp);
        Assert.Equal("http", observer.Scheme);
        Assert.False(response.Headers.Contains("Strict-Transport-Security"));
    }

    [Fact]
    public async Task Loopback_is_not_a_trusted_proxy_unless_declared()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(configureServices: ObserveRequests(observer));
        using var client = factory.CreateClient();

        await client.SendAsync(ForwardedRequest("::1"));

        Assert.Equal(IPAddress.IPv6Loopback, observer.RemoteIp);
        Assert.Equal("http", observer.Scheme);
    }

    [Fact]
    public async Task Forwarded_headers_from_an_unknown_connection_address_are_ignored()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(configureServices: ObserveRequests(observer));
        using var client = factory.CreateClient();
        var request = ForwardedRequest("10.1.2.3");
        request.Headers.Remove("X-Test-Remote-Ip");

        await client.SendAsync(request);

        Assert.Null(observer.RemoteIp);
        Assert.Equal("http", observer.Scheme);
    }

    [Fact]
    public async Task Forwarded_headers_are_ignored_when_the_API_is_declared_direct()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(
            c =>
            {
                c.Remove("Proxy:KnownNetworks:0");
                c["Proxy:Direct"] = "true";
            },
            ObserveRequests(observer));
        using var client = factory.CreateClient();

        await client.SendAsync(ForwardedRequest("10.1.2.3"));

        Assert.Equal(IPAddress.Parse("10.1.2.3"), observer.RemoteIp);
        Assert.Equal("http", observer.Scheme);
    }

    [Fact]
    public async Task A_multi_hop_or_malformed_forwarded_chain_from_a_declared_proxy_is_handled_without_error()
    {
        var observer = new RequestObserver();
        using var factory = ProductionFactory(configureServices: ObserveRequests(observer));
        using var client = factory.CreateClient();
        var request = ForwardedRequest("10.1.2.3");
        request.Headers.Remove("X-Forwarded-For");
        request.Headers.Add("X-Forwarded-For", "198.51.100.77, lixo-que-nao-e-ip, 203.0.113.9");

        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // --- Invariante 5 e cabecalhos: respostas com segredo nunca cacheaveis ------------------------------------------

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, string method, string path) =>
        await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) ? string.Join(",", values) : null;

    [Theory]
    [InlineData("GET", "/auth/me")]
    [InlineData("POST", "/auth/login")]
    [InlineData("GET", "/vault/entries")]
    [InlineData("POST", "/vault/password-evaluation/recalculate")]
    [InlineData("POST", "/passwords/generate")]
    public async Task Responses_that_carry_secrets_are_never_cacheable(string method, string path)
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        var response = await SendAsync(client, method, path);

        Assert.Contains("no-store", response.Headers.CacheControl?.ToString() ?? Header(response, "Cache-Control"));
    }

    [Fact]
    public async Task Responses_outside_the_sensitive_families_are_not_marked_no_store()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health");

        Assert.Null(Header(response, "Cache-Control"));
    }

    [Fact]
    public async Task Every_response_carries_the_security_headers_in_every_environment()
    {
        using var development = new ApiFactory();
        using var production = ProductionFactory();

        foreach (var factory in new[] { development, production })
        {
            using var client = factory.CreateClient();
            foreach (var path in new[] { "/health", "/auth/me", "/rota-que-nao-existe" })
            {
                var response = await client.GetAsync(path);

                Assert.Equal("nosniff", Header(response, "X-Content-Type-Options"));
                Assert.Equal("no-referrer", Header(response, "Referrer-Policy"));
                Assert.Equal("default-src 'none'; frame-ancestors 'none'", Header(response, "Content-Security-Policy"));
            }
        }
    }

    // --- HSTS: so em respostas HTTPS de Production -------------------------------------------------------------------

    private static HttpClient ClientFor(ApiFactory factory, string baseAddress) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri(baseAddress) });

    [Fact]
    public async Task Production_https_responses_carry_HSTS_without_includeSubDomains_or_preload()
    {
        using var factory = ProductionFactory();
        using var client = ClientFor(factory, $"https://{ApiHost}");

        var response = await client.GetAsync("/health");

        var hsts = Header(response, "Strict-Transport-Security");
        Assert.NotNull(hsts);
        Assert.Contains("max-age=2592000", hsts);
        Assert.DoesNotContain("includeSubDomains", hsts, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("preload", hsts, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task HSTS_max_age_is_configurable()
    {
        using var factory = ProductionFactory(c => c["Hsts:MaxAgeDays"] = "1");
        using var client = ClientFor(factory, $"https://{ApiHost}");

        var response = await client.GetAsync("/health");

        Assert.Contains("max-age=86400", Header(response, "Strict-Transport-Security"));
    }

    [Fact]
    public async Task Production_http_responses_do_not_carry_HSTS()
    {
        using var factory = ProductionFactory();
        using var client = ClientFor(factory, $"http://{ApiHost}");

        var response = await client.GetAsync("/health");

        Assert.False(response.Headers.Contains("Strict-Transport-Security"));
    }

    [Fact]
    public async Task Development_https_responses_do_not_carry_HSTS()
    {
        using var factory = new ApiFactory();
        using var client = ClientFor(factory, $"https://{ApiHost}");

        var response = await client.GetAsync("/health");

        Assert.False(response.Headers.Contains("Strict-Transport-Security"));
    }

    // --- Invariante 6: erro inesperado nao vaza ----------------------------------------------------------------------

    private sealed class CapturingLoggerProvider : ILoggerProvider
    {
        public ConcurrentBag<(LogLevel Level, Exception? Exception)> Entries { get; } = [];

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(this);

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(CapturingLoggerProvider owner) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                owner.Entries.Add((logLevel, exception));
        }
    }

    [Fact]
    public async Task Production_unhandled_exception_answers_a_generic_500_and_is_logged()
    {
        var logs = new CapturingLoggerProvider();
        using var factory = ProductionFactory(configureServices: services =>
        {
            // A caixa de saida real nunca lanca (keytography-024); esta forca o erro inesperado no cadastro.
            services.RemoveAll<IEmailOutbox>();
            services.AddSingleton<IEmailOutbox>(new ThrowingEmailOutbox($"{Secret} em Data Source=/segredo/keytography.db"));
            services.AddSingleton<ILoggerProvider>(logs);
        });
        using var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/auth/register", new RegisterRequest("ana", "ana@example.com", "supersecret1"));

        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.DoesNotContain(Secret, body);
        Assert.DoesNotContain("Exception", body);
        Assert.DoesNotContain("   at ", body);
        Assert.DoesNotContain("Data Source", body);
        Assert.Equal("nosniff", Header(response, "X-Content-Type-Options"));
        Assert.Contains(logs.Entries, e => e.Level == LogLevel.Error && e.Exception is InvalidOperationException);
    }
}
