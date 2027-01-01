namespace Keytography.Domain;

/// <summary>
/// Mensagem a entregar. <see cref="Id"/> e o unico identificador que pode aparecer em log (keytography-024):
/// o endereco, o assunto e o corpo (que traz o token) nunca aparecem.
/// </summary>
public sealed record EmailMessage(Guid Id, string ToEmail, string Subject, string Body)
{
    public static EmailMessage Create(string toEmail, string subject, string body) =>
        new(Guid.NewGuid(), toEmail, subject, body);

    // O corpo traz o token: nem o ToString() do registro o imprime.
    public override string ToString() => $"EmailMessage {Id}";
}
