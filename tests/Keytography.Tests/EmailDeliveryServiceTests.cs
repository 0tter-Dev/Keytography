using System.Collections.Concurrent;
using Keytography.Domain;
using Keytography.Infrastructure.Email;
using Microsoft.Extensions.Logging;

namespace Keytography.Tests;

/// <summary>keytography-024: fila limitada, repeticao com espera crescente, falha permanente, desligamento e logs sem dado sensivel.</summary>
public class EmailDeliveryServiceTests
{
    private const string Address = "ana@example.com";
    private const string Token = "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90";
    private const string Secret = "SEGREDO-DA-EXCECAO";

    private sealed class ListLogger<T> : ILogger<T>
    {
        public ConcurrentQueue<string> Lines { get; } = new();

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            // Inclui a excecao (ToString) de proposito: se algum codigo a passar ao logger, o teste enxerga o vazamento.
            Lines.Enqueue($"{logLevel}: {formatter(state, exception)} {exception}");
        }

        public string All => string.Join("\n", Lines);
    }

    private sealed class ScriptedSender : IEmailSender
    {
        private readonly Func<int, string, CancellationToken, Task> _behaviour;
        private int _attempts;

        public ScriptedSender(Func<int, string, CancellationToken, Task> behaviour) => _behaviour = behaviour;

        public int Attempts => Volatile.Read(ref _attempts);

        public ConcurrentQueue<string> Delivered { get; } = new();

        public async Task SendAsync(string toEmail, string subject, string body, CancellationToken cancellationToken = default)
        {
            var attempt = Interlocked.Increment(ref _attempts);
            await _behaviour(attempt, toEmail, cancellationToken);
            Delivered.Enqueue(toEmail);
        }
    }

    private sealed class Harness : IAsyncDisposable
    {
        public Harness(ScriptedSender sender, Func<EmailDeliveryOptions>? options = null)
        {
            Sender = sender;
            Delays = new ConcurrentQueue<TimeSpan>();
            var baseOptions = options?.Invoke();
            Options = new EmailDeliveryOptions
            {
                Capacity = baseOptions?.Capacity ?? EmailDeliveryOptions.DefaultCapacity,
                MaxAttempts = baseOptions?.MaxAttempts ?? EmailDeliveryOptions.DefaultMaxAttempts,
                AttemptTimeout = baseOptions?.AttemptTimeout ?? EmailDeliveryOptions.DefaultAttemptTimeout,
                ShutdownDrain = baseOptions?.ShutdownDrain ?? EmailDeliveryOptions.DefaultShutdownDrain,
                // Relogio falso: registra a espera pedida e volta na hora.
                Delay = (delay, _) =>
                {
                    Delays.Enqueue(delay);
                    return Task.CompletedTask;
                }
            };
            OutboxLog = new ListLogger<BackgroundEmailOutbox>();
            ServiceLog = new ListLogger<EmailDeliveryService>();
            Outbox = new BackgroundEmailOutbox(Options, OutboxLog);
            Service = new EmailDeliveryService(Outbox, sender, Options, ServiceLog);
        }

        public ScriptedSender Sender { get; }
        public ConcurrentQueue<TimeSpan> Delays { get; }
        public EmailDeliveryOptions Options { get; }
        public ListLogger<BackgroundEmailOutbox> OutboxLog { get; }
        public ListLogger<EmailDeliveryService> ServiceLog { get; }
        public BackgroundEmailOutbox Outbox { get; }
        public EmailDeliveryService Service { get; }

        public string AllLogs => OutboxLog.All + "\n" + ServiceLog.All;

        public EmailMessage Enqueue(string to = Address)
        {
            var message = EmailMessage.Create(to, "Assunto", $"Use o token: {Token}");
            Outbox.Enqueue(message);
            return message;
        }

        public async ValueTask DisposeAsync()
        {
            await Service.StopAsync(CancellationToken.None);
            Service.Dispose();
        }
    }

    private static async Task WaitUntilAsync(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            Assert.True(DateTime.UtcNow < deadline, "A condicao nao foi atingida a tempo.");
            await Task.Delay(10);
        }
    }

    private static Task Transient(string message = "falha transitoria") =>
        Task.FromException(new EmailSendException(permanent: false, message));

    // --- Entrega e novas tentativas ---------------------------------------------------------------------------------

    [Fact]
    public async Task A_message_is_delivered_once_to_the_sender()
    {
        var sender = new ScriptedSender((_, _, _) => Task.CompletedTask);
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue();

        await WaitUntilAsync(() => sender.Delivered.Count == 1);
        Assert.Equal(1, sender.Attempts);
        Assert.Empty(harness.Delays);
    }

    [Fact]
    public async Task A_transient_failure_is_retried_with_growing_waits_until_it_succeeds()
    {
        var sender = new ScriptedSender((attempt, _, _) => attempt < 3 ? Transient() : Task.CompletedTask);
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue();

        await WaitUntilAsync(() => sender.Delivered.Count == 1);
        Assert.Equal(3, sender.Attempts);
        Assert.Equal([TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60)], harness.Delays.ToArray());
    }

    [Fact]
    public async Task The_message_is_dropped_after_four_attempts_with_the_documented_waits()
    {
        var sender = new ScriptedSender((_, _, _) => Transient());
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue();

        await WaitUntilAsync(() => harness.ServiceLog.Lines.Any(l => l.Contains("descartado")));
        Assert.Equal(4, sender.Attempts);
        Assert.Empty(sender.Delivered);
        Assert.Equal(
            [TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60), TimeSpan.FromMinutes(5)],
            harness.Delays.ToArray());
    }

    [Fact]
    public async Task A_permanent_failure_is_not_retried()
    {
        var sender = new ScriptedSender((_, _, _) => Task.FromException(new EmailSendException(permanent: true, "SmtpCommandException")));
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue();

        await WaitUntilAsync(() => harness.ServiceLog.Lines.Any(l => l.Contains("falha permanente")));
        Assert.Equal(1, sender.Attempts);
        Assert.Empty(harness.Delays);
    }

    [Fact]
    public async Task An_attempt_that_hangs_is_cut_by_the_timeout_and_counted_as_transient()
    {
        var sender = new ScriptedSender((_, _, cancellation) => Task.Delay(Timeout.Infinite, cancellation));
        await using var harness = new Harness(
            sender, () => new EmailDeliveryOptions { MaxAttempts = 2, AttemptTimeout = TimeSpan.FromMilliseconds(50) });
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue();

        await WaitUntilAsync(() => harness.ServiceLog.Lines.Any(l => l.Contains("descartado")));
        Assert.Equal(2, sender.Attempts);
        Assert.Contains("Timeout", harness.ServiceLog.All);
    }

    [Fact]
    public async Task An_unexpected_exception_does_not_stop_the_consumer_and_the_next_message_is_delivered()
    {
        var sender = new ScriptedSender((_, to, _) =>
            to == "quebra@example.com" ? Task.FromException(new InvalidOperationException(Secret)) : Task.CompletedTask);
        await using var harness = new Harness(sender, () => new EmailDeliveryOptions { MaxAttempts = 1 });
        await harness.Service.StartAsync(CancellationToken.None);

        harness.Enqueue("quebra@example.com");
        harness.Enqueue("ok@example.com");

        await WaitUntilAsync(() => sender.Delivered.Count == 1);
        Assert.Equal("ok@example.com", sender.Delivered.Single());
    }

    // --- Nada sensivel no registro (invariante 1) -------------------------------------------------------------------

    [Fact]
    public async Task Failures_are_logged_with_the_internal_id_only_never_the_address_the_token_or_the_exception_text()
    {
        var sender = new ScriptedSender((_, to, _) =>
            Task.FromException(new InvalidOperationException($"{Secret} {to} {Token} smtp-password-de-teste")));
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);

        var message = harness.Enqueue();

        await WaitUntilAsync(() => harness.ServiceLog.Lines.Any(l => l.Contains("descartado")));
        var logs = harness.AllLogs;
        Assert.Contains(message.Id.ToString(), logs);
        Assert.Contains("InvalidOperationException", logs);
        Assert.DoesNotContain(Secret, logs);
        Assert.DoesNotContain(Address, logs);
        Assert.DoesNotContain(Token, logs);
        Assert.DoesNotContain("smtp-password-de-teste", logs);
    }

    // --- Fila limitada (invariante 9) -------------------------------------------------------------------------------

    [Fact]
    public void A_full_queue_drops_the_new_message_and_logs_only_its_id()
    {
        var sender = new ScriptedSender((_, _, _) => Task.CompletedTask);
        var harness = new Harness(sender, () => new EmailDeliveryOptions { Capacity = 3 });

        var results = Enumerable.Range(0, 5).Select(_ => harness.Enqueue()).ToList();

        Assert.Equal(3, harness.Outbox.Reader.Count);
        var dropped = harness.OutboxLog.Lines.Count(l => l.Contains("descartado"));
        Assert.Equal(2, dropped);
        Assert.Contains(results[3].Id.ToString(), harness.OutboxLog.All);
        Assert.Contains(results[4].Id.ToString(), harness.OutboxLog.All);
        Assert.DoesNotContain(Address, harness.AllLogs);
        Assert.DoesNotContain(Token, harness.AllLogs);
    }

    [Fact]
    public void Enqueue_reports_whether_the_message_was_accepted_and_never_throws()
    {
        var harness = new Harness(new ScriptedSender((_, _, _) => Task.CompletedTask), () => new EmailDeliveryOptions { Capacity = 1 });

        Assert.True(harness.Outbox.Enqueue(EmailMessage.Create(Address, "A", "B")));
        Assert.False(harness.Outbox.Enqueue(EmailMessage.Create(Address, "A", "B")));
    }

    // --- Desligamento -----------------------------------------------------------------------------------------------

    [Fact]
    public async Task On_shutdown_the_attempt_in_flight_and_the_pending_messages_are_still_delivered()
    {
        var release = new TaskCompletionSource();
        var sender = new ScriptedSender((attempt, _, _) => attempt == 1 ? release.Task : Task.CompletedTask);
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);
        harness.Enqueue("um@example.com");
        harness.Enqueue("dois@example.com");
        harness.Enqueue("tres@example.com");
        await WaitUntilAsync(() => sender.Attempts == 1);

        var stopping = harness.Service.StopAsync(CancellationToken.None);
        release.SetResult();
        await stopping.WaitAsync(TimeSpan.FromSeconds(10));

        Assert.Equal(["um@example.com", "dois@example.com", "tres@example.com"], sender.Delivered.ToArray());
    }

    [Fact]
    public async Task On_shutdown_an_attempt_that_never_finishes_is_cut_at_the_drain_limit()
    {
        var sender = new ScriptedSender((_, _, cancellation) => Task.Delay(Timeout.Infinite, cancellation));
        await using var harness = new Harness(
            sender, () => new EmailDeliveryOptions { ShutdownDrain = TimeSpan.FromMilliseconds(200) });
        await harness.Service.StartAsync(CancellationToken.None);
        harness.Enqueue();
        await WaitUntilAsync(() => sender.Attempts == 1);

        await harness.Service.StopAsync(CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(10));

        Assert.Empty(sender.Delivered);
        Assert.Contains("desligamento", harness.ServiceLog.All);
    }

    [Fact]
    public async Task On_shutdown_a_failed_message_is_not_retried()
    {
        var release = new TaskCompletionSource();
        var sender = new ScriptedSender(async (attempt, _, _) =>
        {
            await release.Task;
            throw new EmailSendException(permanent: false, "IOException");
        });
        await using var harness = new Harness(sender);
        await harness.Service.StartAsync(CancellationToken.None);
        harness.Enqueue();
        await WaitUntilAsync(() => sender.Attempts == 1);

        var stopping = harness.Service.StopAsync(CancellationToken.None);
        release.SetResult();
        await stopping.WaitAsync(TimeSpan.FromSeconds(10));

        Assert.Equal(1, sender.Attempts);
        Assert.Empty(harness.Delays);
    }

    [Fact]
    public void The_documented_policy_constants_are_the_approved_ones()
    {
        Assert.Equal(200, EmailDeliveryOptions.DefaultCapacity);
        Assert.Equal(4, EmailDeliveryOptions.DefaultMaxAttempts);
        Assert.Equal(
            [TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60), TimeSpan.FromMinutes(5)],
            EmailDeliveryOptions.DefaultRetryDelays.ToArray());
        Assert.Equal(TimeSpan.FromSeconds(30), EmailDeliveryOptions.DefaultAttemptTimeout);
        Assert.Equal(TimeSpan.FromSeconds(10), EmailDeliveryOptions.DefaultShutdownDrain);
    }
}
