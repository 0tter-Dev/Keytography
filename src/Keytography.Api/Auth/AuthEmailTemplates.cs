using Keytography.Domain;

namespace Keytography.Api.Auth;

/// <summary>
/// Textos dos e-mails de autenticacao (keytography-024): pt-BR, so texto simples, texto fixo + prazo + token.
/// Nenhum dado do usuario entra no assunto nem no corpo alem do token. O link (keytography-025, ADR-0011) leva o token
/// no <b>fragmento</b> (<c>#token=</c>), que o navegador nao envia ao servidor nem ao <c>Referer</c>; o dominio vem so de
/// <c>Web:BaseUrl</c>. O token tambem segue em texto, como alternativa se o link nao abrir.
/// </summary>
public static class AuthEmailTemplates
{
    public const string VerificationSubject = "Confirme seu e-mail - Keytography";
    public const string PasswordResetSubject = "Redefinição de senha - Keytography";

    /// <param name="webBaseUrl">Origem da interface, ja normalizada e sem barra final (<see cref="Web.WebBaseUrl.Resolve"/>).</param>
    public static EmailMessage Create(string toEmail, UserTokenPurpose purpose, string token, int lifetimeHours, string webBaseUrl)
    {
        var validity = lifetimeHours == 1 ? "1 hora" : $"{lifetimeHours} horas";
        return purpose switch
        {
            UserTokenPurpose.EmailVerification => EmailMessage.Create(
                toEmail,
                VerificationSubject,
                $"Para confirmar seu e-mail, abra o link a seguir (vale por {validity}):\r\n\r\n{webBaseUrl}/verify-email#token={token}\r\n\r\n" +
                $"Se o link não abrir, copie o token abaixo e cole na tela de confirmação:\r\n\r\n{token}\r\n\r\n" +
                "Se você não criou uma conta no Keytography, ignore esta mensagem."),
            UserTokenPurpose.PasswordReset => EmailMessage.Create(
                toEmail,
                PasswordResetSubject,
                $"Para redefinir sua senha, abra o link a seguir (vale por {validity}):\r\n\r\n{webBaseUrl}/reset-password#token={token}\r\n\r\n" +
                $"Se o link não abrir, copie o token abaixo e cole na tela de redefinição:\r\n\r\n{token}\r\n\r\n" +
                "Se você não pediu a redefinição, ignore esta mensagem: sua senha continua a mesma."),
            _ => throw new ArgumentOutOfRangeException(nameof(purpose))
        };
    }
}
