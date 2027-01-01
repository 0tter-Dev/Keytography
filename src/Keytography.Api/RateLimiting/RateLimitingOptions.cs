namespace Keytography.Api.RateLimiting;

/// <summary>Limite de uma politica: no maximo <see cref="PermitLimit"/> requisicoes por janela de <see cref="WindowSeconds"/>.</summary>
public sealed class RateLimitPolicyOptions
{
    public const int MaxPermitLimit = 1000;
    public const int MaxWindowSeconds = 24 * 60 * 60;

    public RateLimitPolicyOptions()
    {
    }

    public RateLimitPolicyOptions(int permitLimit, int windowSeconds)
    {
        PermitLimit = permitLimit;
        WindowSeconds = windowSeconds;
    }

    public int PermitLimit { get; set; }

    public int WindowSeconds { get; set; }

    public TimeSpan Window => TimeSpan.FromSeconds(WindowSeconds);

    public bool IsValid => PermitLimit is >= 1 and <= MaxPermitLimit && WindowSeconds is >= 1 and <= MaxWindowSeconds;
}

/// <summary>
/// Limites de tentativas dos endpoints de autenticacao (secao "RateLimiting" da configuracao; keytography-023).
/// Os padroes sao os aprovados no plano; todos sao configuraveis, e nao ha chave para desliga-los.
/// </summary>
public sealed class RateLimitingOptions
{
    public const string SectionName = "RateLimiting";

    // Por endereco do cliente.
    public RateLimitPolicyOptions Login { get; set; } = new(10, 15 * 60);

    public RateLimitPolicyOptions Register { get; set; } = new(5, 60 * 60);

    public RateLimitPolicyOptions ForgotPassword { get; set; } = new(5, 60 * 60);

    public RateLimitPolicyOptions VerifyEmail { get; set; } = new(10, 15 * 60);

    public RateLimitPolicyOptions ResetPassword { get; set; } = new(10, 15 * 60);

    // Mesmos valores do forgot-password (keytography-024): reenviar a verificacao e pedir um e-mail a terceiros.
    public RateLimitPolicyOptions ResendVerification { get; set; } = new(5, 60 * 60);

    // Por endereco + identificador informado (login ou e-mail).
    public RateLimitPolicyOptions LoginIdentifier { get; set; } = new(5, 15 * 60);

    public RateLimitPolicyOptions ForgotPasswordIdentifier { get; set; } = new(3, 60 * 60);

    public RateLimitPolicyOptions ResendVerificationIdentifier { get; set; } = new(3, 60 * 60);

    // Por usuario autenticado.
    public RateLimitPolicyOptions ChangePassword { get; set; } = new(5, 15 * 60);

    public IEnumerable<(string Name, RateLimitPolicyOptions Policy)> Policies =>
    [
        (nameof(Login), Login),
        (nameof(Register), Register),
        (nameof(ForgotPassword), ForgotPassword),
        (nameof(VerifyEmail), VerifyEmail),
        (nameof(ResetPassword), ResetPassword),
        (nameof(ResendVerification), ResendVerification),
        (nameof(LoginIdentifier), LoginIdentifier),
        (nameof(ForgotPasswordIdentifier), ForgotPasswordIdentifier),
        (nameof(ResendVerificationIdentifier), ResendVerificationIdentifier),
        (nameof(ChangePassword), ChangePassword)
    ];

    /// <summary>A maior janela configurada: o <c>Retry-After</c> de reserva quando o limitador nao informa o tempo.</summary>
    public int MaxConfiguredWindowSeconds => Policies.Max(p => p.Policy.WindowSeconds);

    /// <summary>Falha cedo, no startup, se algum valor estiver fora do intervalo aceito (a mensagem nunca ecoa o valor).</summary>
    public void Validate()
    {
        var invalid = Policies.Where(p => p.Policy is null || !p.Policy.IsValid).Select(p => $"{SectionName}:{p.Name}").ToList();
        if (invalid.Count > 0)
        {
            throw new InvalidOperationException(
                $"RateLimiting inválido em {string.Join(", ", invalid)}: PermitLimit deve ficar entre 1 e " +
                $"{RateLimitPolicyOptions.MaxPermitLimit} e WindowSeconds entre 1 e {RateLimitPolicyOptions.MaxWindowSeconds}.");
        }
    }
}
