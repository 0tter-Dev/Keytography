using System.Security.Cryptography;
using Keytography.Api.Web;
using Keytography.Domain;
using Keytography.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Keytography.Api.Auth;

/// <summary>
/// Emite os tokens de verificacao e de redefinicao enviados por e-mail (keytography-024, ADR-0010).
/// A contagem do teto, a invalidacao dos tokens anteriores e a insercao do novo acontecem na mesma transacao, que
/// no SQLite toma o lock de escrita ao comecar (antes de qualquer leitura): duas emissoes simultaneas da mesma
/// conta se enfileiram e nunca passam do teto nem deixam dois tokens de verificacao validos.
/// </summary>
public sealed class EmailTokenIssuer
{
    public const int VerificationLifetimeHours = 24;
    public const int PasswordResetLifetimeHours = 1;

    /// <summary>E-mails por hora, por conta e finalidade. Maior que o limite por endereco + e-mail (3), para um unico endereco nao esgotar a cota da vitima.</summary>
    public const int CeilingPerHour = 6;

    private readonly KeytographyDbContext _db;
    private readonly IEmailOutbox _outbox;
    private readonly TimeProvider _time;
    private readonly IConfiguration _configuration;

    public EmailTokenIssuer(KeytographyDbContext db, IEmailOutbox outbox, TimeProvider time, IConfiguration configuration)
    {
        _db = db;
        _outbox = outbox;
        _time = time;
        _configuration = configuration;
    }

    public static int LifetimeHours(UserTokenPurpose purpose) =>
        purpose == UserTokenPurpose.EmailVerification ? VerificationLifetimeHours : PasswordResetLifetimeHours;

    /// <summary>Token novo de uma conta que acaba de nascer: entra no mesmo <c>SaveChanges</c> do cadastro e conta para o teto.</summary>
    public UserToken CreateToken(Guid userId, UserTokenPurpose purpose)
    {
        var now = _time.GetUtcNow();
        return new UserToken
        {
            UserId = userId,
            Purpose = purpose,
            Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
            CreatedAt = now,
            ExpiresAt = now.AddHours(LifetimeHours(purpose))
        };
    }

    /// <summary>Enfileira o e-mail do token. Nunca espera nem lanca: a resposta nao depende da entrega.</summary>
    public void Enqueue(string toEmail, UserToken token) =>
        _outbox.Enqueue(AuthEmailTemplates.Create(
            toEmail, token.Purpose, token.Token, LifetimeHours(token.Purpose), WebBaseUrl.Resolve(_configuration)));

    /// <summary>
    /// Emite um token novo e enfileira o e-mail, a menos que a conta ja tenha <see cref="CeilingPerHour"/> tokens da
    /// finalidade na ultima hora: acima do teto nada e criado, invalidado nem enfileirado (o token valido que a pessoa
    /// ainda tem continua valendo). <paramref name="invalidatePrevious"/> invalida os anteriores ainda nao usados.
    /// </summary>
    /// <returns><c>true</c> se um token foi emitido.</returns>
    public async Task<bool> IssueAsync(
        User user, UserTokenPurpose purpose, bool invalidatePrevious, CancellationToken cancellationToken)
    {
        UserToken token;
        await using (var transaction = await _db.Database.BeginTransactionAsync(cancellationToken))
        {
            var now = _time.GetUtcNow();
            var since = now.AddHours(-1);
            var issuedLastHour = await _db.UserTokens.CountAsync(
                t => t.UserId == user.Id && t.Purpose == purpose && t.CreatedAt > since, cancellationToken);
            if (issuedLastHour >= CeilingPerHour)
            {
                return false;
            }

            if (invalidatePrevious)
            {
                await _db.UserTokens
                    .Where(t => t.UserId == user.Id && t.Purpose == purpose && t.UsedAt == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(t => t.UsedAt, (DateTimeOffset?)now), cancellationToken);
            }

            token = CreateToken(user.Id, purpose);
            _db.UserTokens.Add(token);
            await _db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        Enqueue(user.Email, token);
        return true;
    }
}
