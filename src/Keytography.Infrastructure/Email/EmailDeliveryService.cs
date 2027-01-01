using Keytography.Domain;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Keytography.Infrastructure.Email;

/// <summary>
/// Consumidor unico da fila (keytography-024, ADR-0010): entrega cada mensagem com ate
/// <see cref="EmailDeliveryOptions.MaxAttempts"/> tentativas e espera crescente; falha permanente nao repete.
/// Os registros trazem so o identificador interno, o tipo da falha e o numero da tentativa: nunca o endereco, o
/// token, o corpo nem o texto da excecao (que, no MailKit, traz a resposta do servidor).
/// </summary>
public sealed class EmailDeliveryService : BackgroundService
{
    private readonly BackgroundEmailOutbox _outbox;
    private readonly IEmailSender _sender;
    private readonly EmailDeliveryOptions _options;
    private readonly ILogger<EmailDeliveryService> _logger;

    public EmailDeliveryService(
        BackgroundEmailOutbox outbox,
        IEmailSender sender,
        EmailDeliveryOptions options,
        ILogger<EmailDeliveryService> logger)
    {
        _outbox = outbox;
        _sender = sender;
        _options = options;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Depois do pedido de parada, o que ja esta na fila e a tentativa em andamento ainda podem terminar por
        // ShutdownDrain; passado esse prazo, o que sobrou se perde (como num reinicio).
        using var drainLimit = new CancellationTokenSource();
        await using var registration = stoppingToken.Register(() => drainLimit.CancelAfter(_options.ShutdownDrain));

        while (!stoppingToken.IsCancellationRequested)
        {
            EmailMessage message;
            try
            {
                message = await _outbox.Reader.ReadAsync(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }

            await DeliverSafelyAsync(message, stoppingToken, drainLimit.Token);
        }

        while (!drainLimit.IsCancellationRequested && _outbox.Reader.TryRead(out var pending))
        {
            await DeliverSafelyAsync(pending, stoppingToken, drainLimit.Token);
        }
    }

    private async Task DeliverSafelyAsync(EmailMessage message, CancellationToken stopping, CancellationToken hardStop)
    {
        try
        {
            await DeliverAsync(message, stopping, hardStop);
        }
        catch (Exception exception)
        {
            // Uma excecao inesperada nunca derruba o consumidor: as demais mensagens seguem.
            _logger.LogError("E-mail {MessageId}: erro inesperado no consumidor ({FailureKind}).", message.Id, exception.GetType().Name);
        }
    }

    private async Task DeliverAsync(EmailMessage message, CancellationToken stopping, CancellationToken hardStop)
    {
        for (var attempt = 1; attempt <= _options.MaxAttempts; attempt++)
        {
            string failureKind;
            bool permanent;
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(hardStop);
                timeout.CancelAfter(_options.AttemptTimeout);
                await _sender.SendAsync(message.ToEmail, message.Subject, message.Body, timeout.Token);
                return;
            }
            catch (EmailSendException exception)
            {
                failureKind = exception.FailureKind;
                permanent = exception.Permanent;
            }
            catch (OperationCanceledException) when (hardStop.IsCancellationRequested)
            {
                _logger.LogWarning("E-mail {MessageId} interrompido pelo desligamento na tentativa {Attempt}.", message.Id, attempt);
                return;
            }
            catch (Exception exception)
            {
                failureKind = exception is OperationCanceledException ? "Timeout" : exception.GetType().Name;
                permanent = false;
            }

            if (permanent || attempt == _options.MaxAttempts)
            {
                _logger.LogError(
                    "E-mail {MessageId} descartado na tentativa {Attempt} ({FailureKind}, {Reason}).",
                    message.Id, attempt, failureKind, permanent ? "falha permanente" : "tentativas esgotadas");
                return;
            }

            if (stopping.IsCancellationRequested)
            {
                _logger.LogWarning("E-mail {MessageId} nao sera repetido: o servico esta parando.", message.Id);
                return;
            }

            var delay = _options.RetryDelays[Math.Min(attempt - 1, _options.RetryDelays.Count - 1)];
            _logger.LogWarning(
                "E-mail {MessageId}: tentativa {Attempt} falhou ({FailureKind}); nova tentativa em {DelaySeconds} s.",
                message.Id, attempt, failureKind, (int)delay.TotalSeconds);

            try
            {
                await _options.Delay(delay, stopping);
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested)
            {
                _logger.LogWarning("E-mail {MessageId} nao sera repetido: o servico esta parando.", message.Id);
                return;
            }
        }
    }
}
