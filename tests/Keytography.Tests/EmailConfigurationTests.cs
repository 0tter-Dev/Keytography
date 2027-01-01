using Keytography.Api.Email;
using Keytography.Domain;
using Keytography.Infrastructure;
using Keytography.Infrastructure.Email;
using Keytography.Tests.TestSupport;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Keytography.Tests;

/// <summary>keytography-024: regras da secao Email, em Production e fora dela, e a escolha do remetente.</summary>
public class EmailConfigurationTests
{
    private const string Secret = "SEGREDO-NAO-PODE-APARECER";

    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value)))
            .Build();

    private static (string Key, string? Value)[] ValidSmtp() =>
    [
        ("Email:Provider", "Smtp"),
        ("Email:Smtp:Host", "smtp.example.test"),
        ("Email:Smtp:Port", "587"),
        ("Email:Smtp:Security", "StartTls"),
        ("Email:Smtp:Username", "smtp-user"),
        ("Email:Smtp:Password", "smtp-senha-de-teste-0123"),
        ("Email:From:Address", "no-reply@example.test"),
        ("Email:From:Name", "Keytography")
    ];

    private static (string Key, string? Value)[] With(params (string Key, string? Value)[] changes) =>
        ValidSmtp().Where(v => changes.All(c => c.Key != v.Key)).Concat(changes).ToArray();

    // --- Fora de Production --------------------------------------------------------------------------------------

    [Fact]
    public void Without_any_configuration_development_keeps_the_log_sender()
    {
        Assert.Empty(EmailConfigurationValidator.Validate(Config(), production: false));
        Assert.Empty(EmailConfigurationValidator.Validate(Config(("Email:Provider", "Log")), production: false));
    }

    [Fact]
    public void An_unknown_provider_is_refused_in_any_environment()
    {
        var errors = EmailConfigurationValidator.Validate(Config(("Email:Provider", Secret)), production: false);

        var error = Assert.Single(errors);
        Assert.Contains("Email:Provider", error);
        Assert.DoesNotContain(Secret, error);
    }

    [Fact]
    public void A_complete_smtp_configuration_is_valid_with_or_without_credentials_in_development()
    {
        Assert.Empty(EmailConfigurationValidator.Validate(Config(ValidSmtp()), production: false));
        Assert.Empty(EmailConfigurationValidator.Validate(
            Config(With(("Email:Smtp:Username", null), ("Email:Smtp:Password", null))), production: false));
    }

    [Theory]
    [InlineData("localhost")]
    [InlineData("127.0.0.1")]
    [InlineData("::1")]
    public void A_local_capture_server_may_use_no_tls_in_development_when_it_is_loopback_without_credentials(string host)
    {
        var config = Config(With(
            ("Email:Smtp:Host", host), ("Email:Smtp:Port", "1025"), ("Email:Smtp:Security", "None"),
            ("Email:Smtp:Username", null), ("Email:Smtp:Password", null)));

        Assert.Empty(EmailConfigurationValidator.Validate(config, production: false));
    }

    [Theory]
    [InlineData("smtp.example.test", null, null)]
    [InlineData("localhost", "smtp-user", "smtp-senha")]
    [InlineData("localhost", "smtp-user", null)]
    [InlineData("10.0.0.5", null, null)]
    public void No_tls_is_refused_for_a_remote_host_or_when_credentials_would_travel_in_plain_text(
        string host, string? username, string? password)
    {
        var config = Config(With(
            ("Email:Smtp:Host", host), ("Email:Smtp:Security", "None"),
            ("Email:Smtp:Username", username), ("Email:Smtp:Password", password)));

        var errors = EmailConfigurationValidator.Validate(config, production: false);

        Assert.Contains(errors, e => e.StartsWith("Email:Smtp:Security"));
    }

    [Fact]
    public void Only_one_of_username_and_password_is_refused()
    {
        var errors = EmailConfigurationValidator.Validate(Config(With(("Email:Smtp:Password", null))), production: false);

        Assert.Contains(errors, e => e.Contains("Email:Smtp:Username"));
    }

    // --- Production (invariante 7) ------------------------------------------------------------------------------

    [Fact]
    public void A_complete_smtp_configuration_is_valid_in_production()
    {
        Assert.Empty(EmailConfigurationValidator.Validate(Config(ValidSmtp()), production: true));
    }

    [Theory]
    [InlineData("None")]
    [InlineData("Auto")]
    [InlineData("StartTlsWhenAvailable")]
    [InlineData("starttls")]
    [InlineData(Secret)]
    public void Production_accepts_only_starttls_and_sslonconnect(string security)
    {
        var errors = EmailConfigurationValidator.Validate(Config(With(("Email:Smtp:Security", security))), production: true);

        var error = Assert.Single(errors);
        Assert.StartsWith("Email:Smtp:Security", error);
        Assert.DoesNotContain(Secret, error);
    }

    [Theory]
    [InlineData("StartTls")]
    [InlineData("SslOnConnect")]
    public void Production_accepts_both_secure_modes(string security) =>
        Assert.Empty(EmailConfigurationValidator.Validate(Config(With(("Email:Smtp:Security", security))), production: true));

    [Fact]
    public void Production_never_accepts_no_tls_even_for_loopback_without_credentials()
    {
        var config = Config(With(
            ("Email:Smtp:Host", "localhost"), ("Email:Smtp:Security", "None"),
            ("Email:Smtp:Username", null), ("Email:Smtp:Password", null)));

        Assert.Contains(EmailConfigurationValidator.Validate(config, production: true), e => e.StartsWith("Email:Smtp:Security"));
    }

    [Fact]
    public void Production_requires_the_smtp_provider()
    {
        Assert.Contains("Email:Provider", Assert.Single(EmailConfigurationValidator.Validate(Config(), production: true)));
        Assert.Contains("Email:Provider", Assert.Single(EmailConfigurationValidator.Validate(Config(("Email:Provider", "Log")), production: true)));
    }

    [Theory]
    [InlineData("Email:Smtp:Host")]
    [InlineData("Email:Smtp:Username")]
    [InlineData("Email:Smtp:Password")]
    [InlineData("Email:From:Address")]
    public void Production_requires_each_of_these_keys(string key)
    {
        var errors = EmailConfigurationValidator.Validate(Config(With((key, null))), production: true);

        Assert.Contains(errors, e => e.StartsWith(key));
    }

    [Theory]
    [InlineData("0")]
    [InlineData("65536")]
    [InlineData("-1")]
    [InlineData(Secret)]
    public void A_port_out_of_range_is_refused_without_echoing_it(string port)
    {
        var errors = EmailConfigurationValidator.Validate(Config(With(("Email:Smtp:Port", port))), production: true);

        var error = Assert.Single(errors);
        Assert.StartsWith("Email:Smtp:Port", error);
        Assert.DoesNotContain(Secret, error);
    }

    [Fact]
    public void Error_messages_never_contain_the_values_of_the_configuration()
    {
        var config = Config(With(
            ("Email:Smtp:Password", Secret), ("Email:Smtp:Security", Secret), ("Email:Smtp:Port", Secret),
            ("Email:From:Address", Secret), ("Email:From:Name", $"{Secret}\nBcc: x@example.test"), ("Email:Smtp:Host", null)));

        var errors = EmailConfigurationValidator.Validate(config, production: true);

        Assert.NotEmpty(errors);
        Assert.All(errors, error => Assert.DoesNotContain(Secret, error));
    }

    // --- Escolha do remetente ---------------------------------------------------------------------------------------

    private static T Resolve<T>(params (string Key, string? Value)[] values) where T : notnull
    {
        var services = new ServiceCollection()
            .AddLogging()
            .AddSingleton(TimeProvider.System)
            .AddSingleton(Config(values))
            .AddEmailDelivery();
        return services.BuildServiceProvider().GetRequiredService<T>();
    }

    [Fact]
    public void The_log_sender_is_the_default_and_the_smtp_sender_is_chosen_by_the_provider()
    {
        Assert.IsType<LoggingEmailSender>(Resolve<IEmailSender>());
        Assert.IsType<LoggingEmailSender>(Resolve<IEmailSender>(("Email:Provider", "Log")));
        Assert.IsType<SmtpEmailSender>(Resolve<IEmailSender>(ValidSmtp()));
    }

    [Fact]
    public void The_endpoints_get_the_background_outbox_and_the_consumer_is_registered()
    {
        var services = new ServiceCollection().AddLogging().AddSingleton(TimeProvider.System).AddSingleton(Config()).AddEmailDelivery();
        using var provider = services.BuildServiceProvider();

        Assert.IsType<BackgroundEmailOutbox>(provider.GetRequiredService<IEmailOutbox>());
        Assert.Same(provider.GetRequiredService<IEmailOutbox>(), provider.GetRequiredService<BackgroundEmailOutbox>());
        Assert.Contains(services, d => d.ImplementationType == typeof(EmailDeliveryService));
    }

    [Fact]
    public void Development_refuses_to_start_with_an_unknown_provider_naming_the_key_but_not_the_value()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Email:Provider"] = Secret });

        var failure = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        var messages = string.Join(" | ", Chain(failure).Select(e => e.Message));
        Assert.Contains("Email:Provider", messages);
        Assert.DoesNotContain(Secret, messages);
    }

    [Fact]
    public void Development_refuses_to_start_with_an_incomplete_smtp_configuration()
    {
        using var factory = new ApiFactory(new Dictionary<string, string?> { ["Email:Provider"] = "Smtp" });

        var failure = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        Assert.Contains("Email:Smtp:Host", string.Join(" | ", Chain(failure).Select(e => e.Message)));
    }

    private static IEnumerable<Exception> Chain(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException!)
        {
            yield return current;
            if (current.InnerException is null)
            {
                yield break;
            }
        }
    }
}
