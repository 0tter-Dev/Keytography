using System.Security.Cryptography;
using Keytography.Domain;
using Keytography.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Keytography.Tests.TestSupport;

public class ApiFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly IReadOnlyDictionary<string, string?> _extraConfiguration;
    private readonly string? _environment;
    private readonly Action<IServiceCollection>? _configureServices;

    // Construtor sem parametros: o xUnit o usa para IClassFixture<ApiFactory>.
    public ApiFactory()
        : this(new Dictionary<string, string?>())
    {
    }

    /// <param name="extraConfiguration">Configuracao adicional (ex.: Sessions:*), aplicada por cima da base.</param>
    /// <param name="environment">Ambiente do host (padrao do WebApplicationFactory: Development).</param>
    /// <param name="configureServices">Ajustes de DI do teste, aplicados depois dos da base.</param>
    internal ApiFactory(
        IReadOnlyDictionary<string, string?> extraConfiguration,
        string? environment = null,
        Action<IServiceCollection>? configureServices = null)
    {
        _extraConfiguration = extraConfiguration;
        _environment = environment;
        _configureServices = configureServices;
    }

    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"keytography-test-{Guid.NewGuid():N}.db");

    // 2048 bits por velocidade de geracao em teste - o minimo de 3072 do ADR-0001
    // vale para a chave real de operacao, nao para chaves descartaveis de teste.
    private readonly RSA _testRecoveryKey = RSA.Create(2048);

    public FakeEmailSender EmailSender { get; } = new();
    public TestTimeProvider Time { get; } = new();
    public SqlHook Sql { get; } = new();

    /// <summary>Decorator observavel do cache real de DEK (sobe o host se ainda nao subiu).</summary>
    public RecordingDekCache DekCache => (RecordingDekCache)Services.GetRequiredService<IDekCache>();
    public string ConnectionString => $"Data Source={_dbPath}";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        if (_environment is not null)
        {
            builder.UseEnvironment(_environment);
        }

        builder.ConfigureAppConfiguration((_, configBuilder) =>
        {
            configBuilder.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Keytography"] = ConnectionString,
                ["Jwt:Key"] = "test-only-signing-key-0123456789-0123456789-0123456789",
                ["Jwt:Issuer"] = "Keytography.Tests",
                ["Jwt:Audience"] = "Keytography.Tests",
                ["Recovery:PrivateKeyPem"] = _testRecoveryKey.ExportRSAPrivateKeyPem()
            });
            // Os testes fazem muitos pedidos do mesmo endereco (ou sem endereco): os tetos sobem ao maximo aceito,
            // sem desligar o limitador. Os testes do limite sobrescrevem a politica que exercitam (extraConfiguration).
            configBuilder.AddInMemoryCollection(RateLimitSettings.HighCeilings());
            configBuilder.AddInMemoryCollection(_extraConfiguration);
        });

        builder.ConfigureServices(services =>
        {
            // Sem acao pendente o gancho nao faz nada.
            services.ConfigureDbContext<KeytographyDbContext>(options => options.AddInterceptors(Sql));

            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(EmailSender);
            // Entrega na hora ao FakeEmailSender (o e-mail ja esta em SentEmails quando a resposta volta). Os testes da
            // fila real trocam esta caixa de saida em configureServices (keytography-024).
            services.RemoveAll<IEmailOutbox>();
            services.AddSingleton<IEmailOutbox>(new InlineEmailOutbox(EmailSender));

            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Time);

            // Mesmo cache em memoria da aplicacao, mas observavel pelos testes de sessao.
            services.RemoveAll<IDekCache>();
            services.AddSingleton<IDekCache>(provider => new RecordingDekCache(
                new MemoryDekCache(provider.GetRequiredService<IMemoryCache>())));

            _configureServices?.Invoke(services);
        });
    }

    public new void Dispose()
    {
        base.Dispose();
        _testRecoveryKey.Dispose();
        SqliteConnection.ClearAllPools();
        if (File.Exists(_dbPath))
        {
            File.Delete(_dbPath);
        }
    }
}
