using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace Keytography.Api.RateLimiting;

public static class AuthRateLimitingExtensions
{
    /// <summary>Teto de corpo dos endpoints limitados: nenhum corpo legitimo de autenticacao chega perto disso.</summary>
    public const int MaxBodyBytes = 16 * 1024;

    public static IServiceCollection AddAuthRateLimiting(this IServiceCollection services)
    {
        services.AddOptions<RateLimitingOptions>()
            .BindConfiguration(RateLimitingOptions.SectionName)
            .Validate(options =>
            {
                options.Validate();
                return true;
            })
            .ValidateOnStart();
        services.AddSingleton<AuthRateLimiter>();

        services.AddRateLimiter(_ => { });
        // Nivel 1 (por endereco; por usuario em change-password): roda no pipeline, antes do corpo, do banco e do hash.
        services.AddOptions<RateLimiterOptions>().Configure<IOptions<RateLimitingOptions>>((limiter, settings) =>
        {
            var options = settings.Value;
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // A janela da politica do endpoint e o Retry-After (o limitador em janela deslizante nao informa o tempo).
            var windows = options.Policies.ToDictionary(p => p.Name, p => p.Policy.Window);
            limiter.OnRejected = (context, _) =>
            {
                var policy = context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName;
                var retryAfter = policy is not null && windows.TryGetValue(PolicyOptionName(policy), out var window)
                    ? window
                    : TimeSpan.FromSeconds(options.MaxConfiguredWindowSeconds);
                return new ValueTask(TooManyAttemptsResult.WriteAsync(context.HttpContext, retryAfter));
            };

            limiter.AddPolicy(RateLimitPolicies.Login, context => Sliding(RateLimitKeys.Address(context), options.Login));
            limiter.AddPolicy(RateLimitPolicies.Register, context => Sliding(RateLimitKeys.Address(context), options.Register));
            limiter.AddPolicy(RateLimitPolicies.ForgotPassword, context => Sliding(RateLimitKeys.Address(context), options.ForgotPassword));
            limiter.AddPolicy(RateLimitPolicies.VerifyEmail, context => Sliding(RateLimitKeys.Address(context), options.VerifyEmail));
            limiter.AddPolicy(RateLimitPolicies.ResetPassword, context => Sliding(RateLimitKeys.Address(context), options.ResetPassword));
            limiter.AddPolicy(RateLimitPolicies.ResendVerification, context => Sliding(RateLimitKeys.Address(context), options.ResendVerification));
            limiter.AddPolicy(RateLimitPolicies.ChangePassword, context => Sliding(RateLimitKeys.User(context), options.ChangePassword));
        });

        return services;
    }

    /// <summary>
    /// Limite de tentativas de um endpoint de autenticacao: politica por endereco (nivel 1), opcionalmente uma por
    /// endereco + identificador (nivel 2, depois de ler o corpo), teto de corpo e os <c>429</c> e <c>413</c> no contrato.
    /// </summary>
    public static RouteHandlerBuilder LimitAttempts<TRequest>(
        this RouteHandlerBuilder builder,
        string policy,
        string? identifierPolicy = null,
        Func<TRequest, string?>? identifier = null)
        where TRequest : class
    {
        builder
            .RequireRateLimiting(policy)
            .WithMetadata(new RequestBodyLimitMetadata(MaxBodyBytes))
            .ProducesProblem(StatusCodes.Status429TooManyRequests)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge);

        if (identifierPolicy is not null)
        {
            ArgumentNullException.ThrowIfNull(identifier);
            builder.AddEndpointFilter(new IdentifierRateLimitFilter<TRequest>(identifierPolicy, identifier));
        }

        return builder;
    }

    /// <summary>Nome da politica no endpoint (<c>forgot-password</c>) para o nome da propriedade em <see cref="RateLimitingOptions"/>.</summary>
    private static string PolicyOptionName(string policy) =>
        string.Concat(policy.Split('-').Select(part => char.ToUpperInvariant(part[0]) + part[1..]));

    private static RateLimitPartition<string> Sliding(string key, RateLimitPolicyOptions options) =>
        RateLimitPartition.GetSlidingWindowLimiter(key, _ => AuthRateLimiter.SlidingWindow(options));

    private sealed class IdentifierRateLimitFilter<TRequest>(string policy, Func<TRequest, string?> identifier) : IEndpointFilter
        where TRequest : class
    {
        public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
        {
            var http = context.HttpContext;
            var request = context.Arguments.OfType<TRequest>().FirstOrDefault();
            var key = RateLimitKeys.Address(http) + "|" + RateLimitKeys.Identifier(request is null ? null : identifier(request));

            return http.RequestServices.GetRequiredService<AuthRateLimiter>().TryAcquire(policy, key, out var retryAfter)
                ? next(context)
                : ValueTask.FromResult<object?>(new TooManyAttemptsResult(retryAfter));
        }
    }
}
