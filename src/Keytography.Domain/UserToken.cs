namespace Keytography.Domain;

public class UserToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required Guid UserId { get; set; }
    public required UserTokenPurpose Purpose { get; set; }
    public required string Token { get; set; }

    /// <summary>
    /// Quando o token foi emitido (keytography-024). O teto de e-mails por hora conta os tokens por esta data,
    /// em vez de contar na memoria, para sobreviver ao reinicio.
    /// </summary>
    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }

    public bool IsValid(DateTimeOffset now) => UsedAt is null && now < ExpiresAt;
}
