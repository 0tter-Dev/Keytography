using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Keytography.Api.Auth;
using Keytography.Api.Web;
using Keytography.Domain;
using Keytography.Infrastructure;
using Keytography.Tests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Keytography.Tests;

/// <summary>
/// keytography-025 (ADR-0011): o e-mail traz o link com o token no <b>fragmento</b> e o token em texto; o dominio do
/// link vem so de <c>Web:BaseUrl</c>; a configuracao e validada ao subir.
/// </summary>
public partial class EmailLinksTests
{
    private const string Password = "supersecret1";
    private const string Secret = "SEGREDO-NA-CONFIGURACAO";

    [GeneratedRegex("^[0-9A-F]{64}$")]
    private static partial Regex TokenFormat();

    [GeneratedRegex(@"(?m)^(https?://\S+)\r?$")]
    private static partial Regex LinkLine();

    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value)))
            .Build();

    private static List<string> Errors(IConfiguration configuration, bool production)
    {
        var errors = new List<string>();
        WebBaseUrl.Validate(configuration, production, errors);
        return errors;
    }

    private static string AllMessages(Exception exception)
    {
        var messages = new List<string>();
        for (Exception? current = exception; current is not null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }

        return string.Join(" | ", messages);
    }

    private static Task<HttpResponseMessage> RegisterAsync(HttpClient client, string login, string email) =>
        client.PostAsJsonAsync("/auth/register", new RegisterRequest(login, email, Password));

    private static async Task<string> StoredTokenAsync(ApiFactory factory, string email, UserTokenPurpose purpose)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<KeytographyDbContext>();
        var userId = await db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync();
        return await db.UserTokens.Where(t => t.UserId == userId && t.Purpose == purpose).OrderBy(t => t.CreatedAt)
            .Select(t => t.Token).LastAsync();
    }

    // --- Configuracao Web:BaseUrl --------------------------------------------------------------------------------------

    public static TheoryData<string> InvalidInAnyEnvironment() => new()
    {
        "app.example.test",
        "/relativo",
        "ftp://app.example.test",
        "javascript:alert(1)",
        "https://",
        $"https://app.example.test/{Secret}",
        $"https://app.example.test?{Secret}",
        $"https://app.example.test#{Secret}",
        $"https://{Secret}@app.example.test",
        $"https://{Secret}:senha@app.example.test",
        $"https://app.example.test {Secret}",
        $"https://app.example.test\\{Secret}",
        "https://app.example.test//",
        $"https://app.example.test/\n{Secret}"
    };

    [Theory]
    [MemberData(nameof(InvalidInAnyEnvironment))]
    public void A_present_and_invalid_base_url_is_refused_in_any_environment_without_printing_the_value(string value)
    {
        foreach (var production in new[] { false, true })
        {
            var errors = Errors(Config(("Web:BaseUrl", value), ("Cors:AllowedOrigins:0", "https://app.example.test")), production);

            Assert.NotEmpty(errors);
            Assert.All(errors, error =>
            {
                Assert.Contains("Web:BaseUrl", error);
                Assert.DoesNotContain(Secret, error);
                Assert.DoesNotContain("app.example.test", error);
            });
        }
    }

    [Theory]
    [InlineData("http://localhost:5173")]
    [InlineData("http://127.0.0.1:5173")]
    [InlineData("http://[::1]:5173")]
    [InlineData("https://app.example.test")]
    public void Outside_production_an_absent_or_loopback_http_or_https_base_url_is_valid(string value)
    {
        Assert.Empty(Errors(Config(("Web:BaseUrl", value)), production: false));
        Assert.Empty(Errors(Config(), production: false));
    }

    [Theory]
    [InlineData("http://app.example.test")]
    [InlineData("http://10.0.0.5:5173")]
    [InlineData("http://localhost.example.test")]
    public void Outside_production_http_is_only_accepted_for_a_loopback_host(string value)
    {
        var error = Assert.Single(Errors(Config(("Web:BaseUrl", value)), production: false));

        Assert.Contains("Web:BaseUrl", error);
        Assert.DoesNotContain("app.example.test", error);
    }

    [Fact]
    public void Production_requires_the_key()
    {
        var error = Assert.Single(Errors(Config(("Cors:AllowedOrigins:0", "https://app.example.test")), production: true));

        Assert.Contains("Web:BaseUrl", error);
    }

    [Theory]
    [InlineData("http://localhost:5173")]
    [InlineData("http://app.example.test")]
    public void Production_requires_https(string value)
    {
        var errors = Errors(Config(("Web:BaseUrl", value), ("Cors:AllowedOrigins:0", value)), production: true);

        Assert.Contains(errors, error => error.Contains("https"));
    }

    [Fact]
    public void Production_requires_the_origin_to_be_one_of_the_cors_origins()
    {
        var configuration = Config(
            ("Web:BaseUrl", "https://app.example.test"),
            ("Cors:AllowedOrigins:0", "https://outro.example.test"));

        var error = Assert.Single(Errors(configuration, production: true));

        Assert.Contains("Cors:AllowedOrigins", error);
        Assert.DoesNotContain("app.example.test", error);
    }

    [Theory]
    [InlineData("https://app.example.test", "https://app.example.test")]
    [InlineData("HTTPS://App.Example.TEST/", "https://app.example.test")]
    [InlineData("https://app.example.test", "https://APP.example.test/")]
    [InlineData("https://app.example.test:443", "https://app.example.test")]
    public void Production_compares_the_origin_after_normalizing_case_trailing_slash_and_default_port(string baseUrl, string cors)
    {
        var configuration = Config(("Web:BaseUrl", baseUrl), ("Cors:AllowedOrigins:0", "https://outro.example.test"), ("Cors:AllowedOrigins:1", cors));

        Assert.Empty(Errors(configuration, production: true));
    }

    [Theory]
    [InlineData(null, "http://localhost:5173")]
    [InlineData("", "http://localhost:5173")]
    [InlineData("https://app.example.test", "https://app.example.test")]
    [InlineData("https://app.example.test/", "https://app.example.test")]
    [InlineData("HTTPS://App.Example.TEST:8443", "https://app.example.test:8443")]
    [InlineData("https://app.example.test:443", "https://app.example.test")]
    [InlineData("http://LOCALHOST:5173/", "http://localhost:5173")]
    public void Resolve_returns_the_normalized_origin_or_the_development_default(string? value, string expected)
    {
        Assert.Equal(expected, WebBaseUrl.Resolve(Config(("Web:BaseUrl", value))));
    }

    [Fact]
    public void The_api_does_not_start_in_development_with_an_invalid_base_url_and_does_not_print_the_value()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Web:BaseUrl"] = $"https://app.example.test/{Secret}" });

        var exception = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        var message = AllMessages(exception);
        Assert.Contains("Web:BaseUrl", message);
        Assert.DoesNotContain(Secret, message);
    }

    // --- Links nos e-mails ---------------------------------------------------------------------------------------------

    [Fact]
    public async Task The_verification_email_has_the_link_with_the_token_only_in_the_fragment_and_the_token_as_text()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(client, "ana", "ana@example.com")).StatusCode);

        var email = Assert.Single(factory.EmailSender.SentEmails);
        var token = await StoredTokenAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification);
        Assert.Matches(TokenFormat(), token);
        var link = Assert.Single(LinkLine().Matches(email.Body)).Groups[1].Value;
        Assert.Equal($"http://localhost:5173/verify-email#token={token}", link);
        Assert.DoesNotContain($"?token={token}", email.Body);
        Assert.DoesNotContain($"/{token}", email.Body);
        Assert.Equal(2, Regex.Count(email.Body, token));
        Assert.Contains($"\r\n\r\n{token}\r\n\r\n", email.Body);
        Assert.Contains("vale por 24 horas", email.Body);
    }

    [Fact]
    public async Task The_password_reset_email_has_the_link_with_the_token_only_in_the_fragment_and_the_token_as_text()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await AuthTestHelper.RegisterVerifyAndLoginAsync(client, factory.EmailSender, "ana", "ana@example.com", Password);

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/auth/forgot-password", new ForgotPasswordRequest("ana@example.com"))).StatusCode);

        var email = factory.EmailSender.SentEmails.Last(e => e.Subject == AuthEmailTemplates.PasswordResetSubject);
        var token = await StoredTokenAsync(factory, "ana@example.com", UserTokenPurpose.PasswordReset);
        Assert.Matches(TokenFormat(), token);
        var link = Assert.Single(LinkLine().Matches(email.Body)).Groups[1].Value;
        Assert.Equal($"http://localhost:5173/reset-password#token={token}", link);
        Assert.DoesNotContain($"?token={token}", email.Body);
        Assert.Equal(2, Regex.Count(email.Body, token));
        Assert.Contains("vale por 1 hora", email.Body);
    }

    [Fact]
    public async Task The_resent_verification_email_has_the_link_with_the_new_token()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();
        await RegisterAsync(client, "ana", "ana@example.com");

        await client.PostAsJsonAsync("/auth/resend-verification", new ResendVerificationRequest("ana@example.com"));

        var email = factory.EmailSender.SentEmails.Last();
        var token = await StoredTokenAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification);
        Assert.Equal($"http://localhost:5173/verify-email#token={token}", Assert.Single(LinkLine().Matches(email.Body)).Groups[1].Value);
    }

    [Fact]
    public async Task The_link_uses_the_configured_origin_normalized()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Web:BaseUrl"] = "HTTPS://App.Example.test:8443/" });
        using var client = factory.CreateClient();

        await RegisterAsync(client, "ana", "ana@example.com");

        var token = await StoredTokenAsync(factory, "ana@example.com", UserTokenPurpose.EmailVerification);
        var link = Assert.Single(LinkLine().Matches(Assert.Single(factory.EmailSender.SentEmails).Body)).Groups[1].Value;
        Assert.Equal($"https://app.example.test:8443/verify-email#token={token}", link);
    }

    [Fact]
    public async Task The_link_domain_never_comes_from_the_request_headers()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Web:BaseUrl"] = "https://app.example.test" });
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/auth/register")
        {
            Content = JsonContent.Create(new RegisterRequest("ana", "ana@example.com", Password))
        };
        request.Headers.Host = "atacante.example.net";
        request.Headers.Add("Origin", "https://atacante.example.net");
        request.Headers.Add("X-Forwarded-Host", "atacante.example.net");
        request.Headers.Add("Referer", "https://atacante.example.net/");

        Assert.Equal(HttpStatusCode.Created, (await client.SendAsync(request)).StatusCode);

        var body = Assert.Single(factory.EmailSender.SentEmails).Body;
        Assert.DoesNotContain("atacante.example.net", body);
        Assert.Contains("https://app.example.test/verify-email#token=", body);
    }
}
