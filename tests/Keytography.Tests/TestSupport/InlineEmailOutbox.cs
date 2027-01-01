using Keytography.Domain;

namespace Keytography.Tests.TestSupport;

/// <summary>
/// Caixa de saida de teste (keytography-024): entrega na hora ao <see cref="IEmailSender"/>, sem fila nem segundo plano.
/// Mantem os testes existentes deterministicos (o e-mail ja esta em <c>SentEmails</c> quando a resposta volta). Como a
/// fila real, nunca lanca. Os testes da fila e da independencia da resposta usam a <c>BackgroundEmailOutbox</c> real.
/// </summary>
public sealed class InlineEmailOutbox(IEmailSender sender) : IEmailOutbox
{
    public bool Enqueue(EmailMessage message)
    {
        try
        {
            sender.SendAsync(message.ToEmail, message.Subject, message.Body).GetAwaiter().GetResult();
            return true;
        }
        catch (Exception)
        {
            return false;
        }
    }
}

/// <summary>Uma caixa de saida que lanca: o unico jeito de forcar um 500 no cadastro, ja que a real nunca lanca.</summary>
public sealed class ThrowingEmailOutbox(string message) : IEmailOutbox
{
    public bool Enqueue(EmailMessage _) => throw new InvalidOperationException(message);
}
