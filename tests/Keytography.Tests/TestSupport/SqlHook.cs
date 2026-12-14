using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Keytography.Tests.TestSupport;

/// <summary>
/// Executa uma acao uma unica vez logo depois de uma consulta que casa com o criterio: reproduz, sem
/// depender de tempo, algo concluido entre uma leitura da API e o passo seguinte.
/// </summary>
public sealed class SqlHook : DbCommandInterceptor
{
    private (Func<string, bool> Matches, Func<Task> Action)? _pending;

    /// <summary>A acao chegou a rodar (um criterio que nao casa nunca deixaria o teste provar nada).</summary>
    public bool Fired { get; private set; }

    public void AfterFirstRead(Func<string, bool> matches, Func<Task> action)
    {
        Fired = false;
        _pending = (matches, action);
    }

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        if (_pending is { } pending && pending.Matches(command.CommandText))
        {
            _pending = null; // antes da acao: ela mesma chama a API e passa por aqui
            await pending.Action();
            Fired = true;
        }

        return result;
    }
}
