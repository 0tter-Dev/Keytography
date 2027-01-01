namespace Keytography.Infrastructure.Email;

/// <summary>
/// Politica de falha do envio em segundo plano (keytography-024, ADR-0010). Os padroes sao constantes do codigo,
/// nao configuracao: um valor errado em producao seria um risco sem ganho. Os testes trocam os tempos.
/// </summary>
public sealed class EmailDeliveryOptions
{
    public const int DefaultCapacity = 200;
    public const int DefaultMaxAttempts = 4;
    public static readonly TimeSpan DefaultAttemptTimeout = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan DefaultShutdownDrain = TimeSpan.FromSeconds(10);

    /// <summary>Espera antes da 2a, 3a e 4a tentativas.</summary>
    public static readonly IReadOnlyList<TimeSpan> DefaultRetryDelays =
        [TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60), TimeSpan.FromMinutes(5)];

    /// <summary>Mensagens que cabem na fila; a seguinte e descartada com registro.</summary>
    public int Capacity { get; init; } = DefaultCapacity;

    /// <summary>Tentativas por mensagem, contando a primeira.</summary>
    public int MaxAttempts { get; init; } = DefaultMaxAttempts;

    public IReadOnlyList<TimeSpan> RetryDelays { get; init; } = DefaultRetryDelays;

    /// <summary>Tempo maximo de cada tentativa (conexao, autenticacao e envio).</summary>
    public TimeSpan AttemptTimeout { get; init; } = DefaultAttemptTimeout;

    /// <summary>Ao desligar, por quanto tempo o servico ainda tenta esvaziar a fila.</summary>
    public TimeSpan ShutdownDrain { get; init; } = DefaultShutdownDrain;

    /// <summary>Espera entre tentativas; os testes a trocam por uma que registra o pedido e volta na hora.</summary>
    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;
}
