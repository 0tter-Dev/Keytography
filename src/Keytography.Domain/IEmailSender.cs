namespace Keytography.Domain;

/// <summary>
/// Transporte de e-mail (keytography-024): entrega uma mensagem ao provedor. Quem o chama e o consumidor da fila
/// (<see cref="IEmailOutbox"/>), nunca um endpoint. Falhas sobem como <see cref="EmailSendException"/>.
/// </summary>
public interface IEmailSender
{
    Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default);
}
