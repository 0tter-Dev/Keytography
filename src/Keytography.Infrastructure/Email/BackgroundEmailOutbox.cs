using System.Threading.Channels;
using Keytography.Domain;
using Microsoft.Extensions.Logging;

namespace Keytography.Infrastructure.Email;

/// <summary>
/// Fila em memoria, limitada (keytography-024). <see cref="Enqueue"/> nao espera e nao lanca; cheia, descarta a
/// mensagem nova registrando apenas o identificador interno. Um reinicio perde as mensagens pendentes (limitacao aceita).
/// </summary>
public sealed class BackgroundEmailOutbox : IEmailOutbox
{
    private readonly Channel<EmailMessage> _channel;
    private readonly ILogger<BackgroundEmailOutbox> _logger;

    public BackgroundEmailOutbox(EmailDeliveryOptions options, ILogger<BackgroundEmailOutbox> logger)
    {
        _logger = logger;
        // Wait (e nao DropWrite) porque so assim TryWrite devolve false quando a fila esta cheia.
        _channel = Channel.CreateBounded<EmailMessage>(new BoundedChannelOptions(options.Capacity)
        {
            FullMode = BoundedChannelFullMode.Wait,
            SingleReader = true,
            SingleWriter = false
        });
    }

    public ChannelReader<EmailMessage> Reader => _channel.Reader;

    public bool Enqueue(EmailMessage message)
    {
        try
        {
            if (_channel.Writer.TryWrite(message))
            {
                return true;
            }

            _logger.LogWarning("E-mail {MessageId} descartado: a fila de envio esta cheia.", message.Id);
            return false;
        }
        catch (Exception exception)
        {
            // Nunca propaga nem registra a mensagem da excecao: a resposta da API nao depende da entrega.
            _logger.LogError("E-mail {MessageId} nao enfileirado ({FailureKind}).", message.Id, exception.GetType().Name);
            return false;
        }
    }
}
