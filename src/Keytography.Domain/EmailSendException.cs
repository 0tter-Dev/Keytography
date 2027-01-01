namespace Keytography.Domain;

/// <summary>
/// Falha de envio sem nenhum dado da mensagem ou do provedor: a excecao original (do MailKit) traz a resposta do
/// servidor, que costuma incluir o endereco, e por isso nao e guardada; so o nome do seu tipo (keytography-024).
/// </summary>
public sealed class EmailSendException : Exception
{
    public EmailSendException(bool permanent, string failureKind)
        : base("Falha no envio de e-mail.")
    {
        Permanent = permanent;
        FailureKind = failureKind;
    }

    /// <summary>Resposta definitiva do servidor (5xx, autenticacao, destinatario recusado): repetir nao adianta.</summary>
    public bool Permanent { get; }

    /// <summary>Nome do tipo da causa (por exemplo <c>SmtpCommandException</c>); nunca a mensagem dela.</summary>
    public string FailureKind { get; }
}
