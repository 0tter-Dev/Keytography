using Keytography.Infrastructure;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Keytography.Tests;

/// <summary>keytography-024: a migracao que cria UserToken.CreatedAt preenche as linhas antigas sem perder nenhuma.</summary>
public class UserTokenMigrationTests : IDisposable
{
    private readonly string _path = Path.Combine(Path.GetTempPath(), $"keytography-migration-{Guid.NewGuid():N}.db");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        if (File.Exists(_path))
        {
            File.Delete(_path);
        }
    }

    [Fact]
    public async Task Old_tokens_get_CreatedAt_from_their_expiry_minus_the_lifetime_of_their_purpose()
    {
        // Sem chave estrangeira: so interessa a tabela de tokens do esquema anterior.
        var options = new DbContextOptionsBuilder<KeytographyDbContext>()
            .UseSqlite($"Data Source={_path};Foreign Keys=False").Options;
        var verification = Guid.NewGuid();
        var reset = Guid.NewGuid();

        await using (var db = new KeytographyDbContext(options))
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261005050635_AddUserSessionIndexes");
            // Mesmo formato em que o EF grava DateTimeOffset no SQLite (com fracao de segundo).
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO UserTokens (Id, UserId, Purpose, Token, ExpiresAt, UsedAt) VALUES
                ({verification.ToString().ToUpperInvariant()}, {Guid.NewGuid().ToString().ToUpperInvariant()}, 0, 'antigo-verificacao', '2027-01-02 10:00:00.1234567+00:00', NULL),
                ({reset.ToString().ToUpperInvariant()}, {Guid.NewGuid().ToString().ToUpperInvariant()}, 1, 'antigo-redefinicao', '2027-01-01 11:00:00+00:00', '2027-01-01 10:30:00+00:00')
                """);

            await migrator.MigrateAsync();
        }

        await using (var db = new KeytographyDbContext(options))
        {
            var tokens = await db.UserTokens.ToDictionaryAsync(t => t.Id);
            Assert.Equal(2, tokens.Count);
            // Verificacao: expira em 24 h; redefinicao: em 1 h. A fracao de segundo e descartada (irrelevante para um teto por hora).
            Assert.Equal(new DateTimeOffset(2027, 1, 1, 10, 0, 0, TimeSpan.Zero), tokens[verification].CreatedAt);
            Assert.Equal(new DateTimeOffset(2027, 1, 1, 10, 0, 0, TimeSpan.Zero), tokens[reset].CreatedAt);
            Assert.Equal("antigo-redefinicao", tokens[reset].Token);
            Assert.NotNull(tokens[reset].UsedAt);
            Assert.Equal(new DateTimeOffset(2027, 1, 2, 10, 0, 0, 123, TimeSpan.Zero).AddTicks(4567), tokens[verification].ExpiresAt);
        }
    }
}
