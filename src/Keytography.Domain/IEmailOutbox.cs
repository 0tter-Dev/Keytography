namespace Keytography.Domain;

/// <summary>
/// Caixa de saida de e-mails (keytography-024). Os endpoints enfileiram aqui e respondem sem esperar o provedor.
/// <see cref="Enqueue"/> nunca espera e nunca lanca: a resposta da API nao pode depender da entrega.
/// </summary>
public interface IEmailOutbox
{
    /// <returns><c>true</c> se a mensagem foi aceita; <c>false</c> se foi descartada (fila cheia ou endereco invalido).</returns>
    bool Enqueue(EmailMessage message);
}
