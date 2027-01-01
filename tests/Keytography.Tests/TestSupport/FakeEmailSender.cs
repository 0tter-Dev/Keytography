using Keytography.Domain;

namespace Keytography.Tests.TestSupport;

/// <summary>
/// Remetente falso. <see cref="SentEmails"/> devolve uma copia: pedidos simultaneos (testes de concorrencia do
/// reenvio, keytography-024) gravam ao mesmo tempo, e uma <c>List</c> compartilhada nao aguenta isso.
/// </summary>
public class FakeEmailSender : IEmailSender
{
    private readonly object _gate = new();
    private readonly List<(string ToEmail, string Subject, string Body)> _sent = [];

    public IReadOnlyList<(string ToEmail, string Subject, string Body)> SentEmails
    {
        get
        {
            lock (_gate)
            {
                return _sent.ToList();
            }
        }
    }

    public Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default)
    {
        lock (_gate)
        {
            _sent.Add((toEmail, subject, body));
        }

        return Task.CompletedTask;
    }
}
