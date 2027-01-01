using Keytography.Domain;

namespace Keytography.Api.Auth;

/// <summary>
/// Textos dos e-mails de autenticacao (keytography-024): pt-BR, so texto simples, texto fixo + prazo + token.
/// Nenhum dado do usuario entra no assunto nem no corpo alem do token. O link com o token vem no keytography-025.
/// </summary>
public static class AuthEmailTemplates
{
    public const string VerificationSubject = "Confirme seu e-mail - Keytography";
    public const string PasswordResetSubject = "Redefinição de senha - Keytography";

    public static EmailMessage Create(string toEmail, UserTokenPurpose purpose, string token, int lifetimeHours)
    {
        var validity = lifetimeHours == 1 ? "1 hora" : $"{lifetimeHours} horas";
        return purpose switch
        {
            UserTokenPurpose.EmailVerification => EmailMessage.Create(
                toEmail,
                VerificationSubject,
                $"Use o token a seguir para confirmar seu e-mail (vale por {validity}):\r\n\r\n{token}\r\n\r\n" +
                "Se você não criou uma conta no Keytography, ignore esta mensagem."),
            UserTokenPurpose.PasswordReset => EmailMessage.Create(
                toEmail,
                PasswordResetSubject,
                $"Use o token a seguir para redefinir sua senha (vale por {validity}):\r\n\r\n{token}\r\n\r\n" +
                "Se você não pediu a redefinição, ignore esta mensagem: sua senha continua a mesma."),
            _ => throw new ArgumentOutOfRangeException(nameof(purpose))
        };
    }
}
