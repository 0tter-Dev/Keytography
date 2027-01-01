using Keytography.Api.Auth;
using Keytography.Domain;
using Keytography.Infrastructure;
using Keytography.Infrastructure.Email;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace Keytography.Api.Email;

public static class EmailDeliveryExtensions
{
    /// <summary>
    /// Envio de e-mail em segundo plano (keytography-024): os endpoints enfileiram em <see cref="IEmailOutbox"/>; um unico
    /// consumidor entrega pelo <see cref="IEmailSender"/> escolhido em <c>Email:Provider</c> (<c>Log</c> ou <c>Smtp</c>).
    /// O provedor e lido na resolucao (nao aqui), para respeitar overrides de configuracao de teste.
    /// </summary>
    public static IServiceCollection AddEmailDelivery(this IServiceCollection services)
    {
        services.AddOptions<EmailOptions>().BindConfiguration(EmailOptions.SectionName);
        services.TryAddSingleton(new EmailDeliveryOptions());
        services.TryAddSingleton<ISmtpTransport, MailKitSmtpTransport>();
        services.TryAddSingleton<IEmailSender>(provider =>
            provider.GetRequiredService<IOptions<EmailOptions>>().Value.UsesSmtp
                ? ActivatorUtilities.CreateInstance<SmtpEmailSender>(provider)
                : ActivatorUtilities.CreateInstance<LoggingEmailSender>(provider));

        services.TryAddSingleton<BackgroundEmailOutbox>();
        services.TryAddSingleton<IEmailOutbox>(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
        services.AddHostedService<EmailDeliveryService>();

        services.AddScoped<EmailTokenIssuer>();
        return services;
    }
}
