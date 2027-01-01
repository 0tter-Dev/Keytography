using System.Threading.RateLimiting;
using Microsoft.Extensions.Options;

namespace Keytography.Api.RateLimiting;

/// <summary>Nomes das politicas do limitador (nivel 1: por endereco ou usuario; nivel 2: por endereco + identificador).</summary>
public static class RateLimitPolicies
{
    public const string Login = "login";
    public const string Register = "register";
    public const string ForgotPassword = "forgot-password";
    public const string VerifyEmail = "verify-email";
    public const string ResetPassword = "reset-password";
    public const string ResendVerification = "resend-verification";
    public const string ChangePassword = "change-password";

    public const string LoginIdentifier = "login-identifier";
    public const string ForgotPasswordIdentifier = "forgot-password-identifier";
    public const string ResendVerificationIdentifier = "resend-verification-identifier";
}

/// <summary>
/// Nivel 2 do limite: por endereco + identificador, consultado depois de o corpo ser lido e antes do banco e do
/// hash de senha. So chega aqui quem passou do limite por endereco (nivel 1), o que mantem as particoes poucas.
/// Janela deslizante do framework (relogio monotonico), em memoria, por processo.
/// </summary>
public sealed class AuthRateLimiter : IDisposable
{
    private const int SegmentsPerWindow = 10;

    private readonly Dictionary<string, (PartitionedRateLimiter<string> Limiter, RateLimitPolicyOptions Options)> _policies = new();
    private int _partitionsCreated;

    public AuthRateLimiter(IOptions<RateLimitingOptions> options)
    {
        Add(RateLimitPolicies.LoginIdentifier, options.Value.LoginIdentifier);
        Add(RateLimitPolicies.ForgotPasswordIdentifier, options.Value.ForgotPasswordIdentifier);
        Add(RateLimitPolicies.ResendVerificationIdentifier, options.Value.ResendVerificationIdentifier);
    }

    /// <summary>Quantas particoes ja foram criadas (observavel pelos testes: a memoria nao cresce com identificadores inventados).</summary>
    public int PartitionsCreated => Volatile.Read(ref _partitionsCreated);

    /// <summary>
    /// Conta uma tentativa. Quando recusada, <paramref name="retryAfter"/> e a janela da politica: o limitador em janela
    /// deslizante do framework nao informa o tempo de espera, e passada uma janela inteira toda tentativa contada ja expirou.
    /// </summary>
    public bool TryAcquire(string policy, string key, out TimeSpan retryAfter)
    {
        var (limiter, options) = _policies[policy];
        using var lease = limiter.AttemptAcquire(key);
        retryAfter = lease.IsAcquired ? TimeSpan.Zero : options.Window;
        return lease.IsAcquired;
    }

    public void Dispose()
    {
        foreach (var (limiter, _) in _policies.Values)
        {
            limiter.Dispose();
        }
    }

    public static SlidingWindowRateLimiterOptions SlidingWindow(RateLimitPolicyOptions options) => new()
    {
        PermitLimit = options.PermitLimit,
        Window = options.Window,
        SegmentsPerWindow = SegmentsPerWindow,
        QueueLimit = 0,
        AutoReplenishment = true
    };

    private void Add(string policy, RateLimitPolicyOptions options) =>
        _policies[policy] = (PartitionedRateLimiter.Create<string, string>(key =>
            RateLimitPartition.GetSlidingWindowLimiter(key, _ =>
            {
                Interlocked.Increment(ref _partitionsCreated);
                return SlidingWindow(options);
            })), options);
}
