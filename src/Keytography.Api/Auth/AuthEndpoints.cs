using System.Security.Claims;
using System.Security.Cryptography;
using Keytography.Domain;
using Keytography.Domain.Security;
using Keytography.Api.RateLimiting;
using Keytography.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Keytography.Api.Auth;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/auth");

        group.MapPost("/register", RegisterAsync).Produces<RegisterResponse>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .LimitAttempts<RegisterRequest>(RateLimitPolicies.Register);
        group.MapPost("/resend-verification", ResendVerificationAsync).Produces<MessageResponse>()
            .LimitAttempts<ResendVerificationRequest>(
                RateLimitPolicies.ResendVerification, RateLimitPolicies.ResendVerificationIdentifier, request => request.Email);
        group.MapPost("/verify-email", VerifyEmailAsync).Produces<MessageResponse>()
            .LimitAttempts<VerifyEmailRequest>(RateLimitPolicies.VerifyEmail);
        group.MapPost("/login", LoginAsync).Produces<LoginResponse>()
            .LimitAttempts<LoginRequest>(RateLimitPolicies.Login, RateLimitPolicies.LoginIdentifier, request => request.Login);
        group.MapPost("/refresh", RefreshAsync).Produces<LoginResponse>();
        group.MapPost("/logout", LogoutAsync).Produces(StatusCodes.Status204NoContent);
        group.MapPost("/logout-all", LogoutAllAsync).RequireAuthorization().Produces(StatusCodes.Status204NoContent);
        group.MapPost("/forgot-password", ForgotPasswordAsync).Produces<MessageResponse>()
            .LimitAttempts<ForgotPasswordRequest>(
                RateLimitPolicies.ForgotPassword, RateLimitPolicies.ForgotPasswordIdentifier, request => request.Email);
        group.MapPost("/reset-password", ResetPasswordAsync).Produces<MessageResponse>()
            .LimitAttempts<ResetPasswordRequest>(RateLimitPolicies.ResetPassword);
        group.MapPost("/change-password", ChangePasswordAsync).RequireAuthorization().Produces(StatusCodes.Status204NoContent)
            .LimitAttempts<ChangePasswordRequest>(RateLimitPolicies.ChangePassword);
        group.MapGet("/me", GetMeAsync).RequireAuthorization().Produces<MeResponse>();
    }

    private static async Task<IResult> RegisterAsync(
        RegisterRequest request,
        KeytographyDbContext db,
        EmailTokenIssuer emailTokens,
        IRecoveryKeyProvider recoveryKeyProvider,
        CancellationToken cancellationToken)
    {
        var login = request.Login?.Trim() ?? string.Empty;
        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        var password = request.Password ?? string.Empty;

        // Endereco estrito (keytography-024): um unico endereco simples. Um valor hostil (quebra de linha, espaco, lista,
        // milhares de caracteres) nunca chega ao banco nem a um cabecalho de e-mail.
        var emailValid = EmailAddressValidator.IsValid(email);
        if (login.Length == 0 || !emailValid)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["login"] = login.Length == 0 ? ["Login é obrigatório."] : [],
                ["email"] = !emailValid ? ["E-mail inválido."] : []
            });
        }

        if (password.Length < 8)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["password"] = ["Senha deve ter ao menos 8 caracteres."]
            });
        }

        var loginTaken = await db.Users.AnyAsync(u => u.Login == login, cancellationToken);
        var emailTaken = await db.Users.AnyAsync(u => u.Email == email, cancellationToken);
        if (loginTaken || emailTaken)
        {
            return Results.Conflict(new { message = "Login ou e-mail já cadastrado." });
        }

        var isFirstUser = !await db.Users.AnyAsync(cancellationToken);

        var user = new User
        {
            Login = login,
            Email = email,
            PasswordHash = PasswordHasher.Hash(password),
            Role = isFirstUser ? UserRole.Admin : UserRole.Member,
            EmailVerified = false
        };

        db.Users.Add(user);

        var verificationToken = emailTokens.CreateToken(user.Id, UserTokenPurpose.EmailVerification);
        db.UserTokens.Add(verificationToken);

        // Geracao da DEK e das duas copias cifradas conforme ADR-0001. Feito aqui porque
        // a senha em texto puro so existe neste momento (e no login); apos autenticado via
        // JWT, o servidor nunca mais a ve.
        using var dek = new SecretBytes(RandomNumberGenerator.GetBytes(AesGcmCipher.KeySizeBytes));
        var salt = Argon2IdKdf.GenerateSalt();
        using var ownerKey = new SecretBytes(Argon2IdKdf.DeriveKey(password, salt));
        db.VaultKeys.Add(new VaultKey
        {
            UserId = user.Id,
            Argon2Salt = salt,
            OwnerWrappedDek = AesGcmCipher.Encrypt(ownerKey.Value, dek.Value),
            RecoveryWrappedDek = RsaEnvelope.Wrap(recoveryKeyProvider.Key, dek.Value)
        });

        await db.SaveChangesAsync(cancellationToken);

        // O envio e em segundo plano: falha ou lentidao do provedor nao muda a resposta nem desfaz o cadastro.
        emailTokens.Enqueue(user.Email, verificationToken);

        return Results.Created(
            $"/auth/users/{user.Id}",
            new RegisterResponse(user.Id, user.Login, user.Email, user.Role.ToString(), user.EmailVerified));
    }

    private static async Task<IResult> VerifyEmailAsync(
        VerifyEmailRequest request,
        KeytographyDbContext db,
        CancellationToken cancellationToken)
    {
        var token = await db.UserTokens.FirstOrDefaultAsync(
            t => t.Token == request.Token && t.Purpose == UserTokenPurpose.EmailVerification,
            cancellationToken);

        if (token is null || !token.IsValid(DateTimeOffset.UtcNow))
        {
            return Results.BadRequest(new { message = "Token de verificação inválido ou expirado." });
        }

        var user = await db.Users.FirstAsync(u => u.Id == token.UserId, cancellationToken);
        user.EmailVerified = true;
        token.UsedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(cancellationToken);

        return Results.Ok(new MessageResponse("E-mail verificado com sucesso."));
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        HttpContext httpContext,
        KeytographyDbContext db,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        var login = request.Login?.Trim() ?? string.Empty;
        var password = request.Password ?? string.Empty;
        var user = await db.Users.FirstOrDefaultAsync(u => u.Login == login, cancellationToken);

        if (user is null || !PasswordHasher.Verify(password, user.PasswordHash))
        {
            return Results.Unauthorized();
        }

        if (!user.EmailVerified)
        {
            return Results.Problem(
                title: "E-mail não verificado.",
                detail: "Confirme seu e-mail antes de fazer login.",
                statusCode: StatusCodes.Status403Forbidden);
        }

        // Desfaz a DEK usando a copia "do dono" (unica vez em que a senha em texto puro
        // esta disponivel); ela fica em cache em memoria, atrelada a sessao criada abaixo,
        // para as operacoes de cofre (ADR-0001, ADR-0002 e ADR-0006).
        SecretBytes? unwrapped;
        try
        {
            unwrapped = await UnwrapOwnerDekAsync(db, user.Id, password, cancellationToken);
        }
        catch (CryptographicException)
        {
            // A senha foi trocada ou redefinida entre a verificacao e a leitura da chave: as
            // credenciais enviadas ja nao valem. Sem troca no meio, a falha e um dado corrompido.
            if (await ReadSecurityStampAsync(db, user.Id, cancellationToken) == user.SecurityStamp)
            {
                throw;
            }

            return Results.Unauthorized();
        }

        using var dek = unwrapped;

        // O cookie de refresh que o navegador enviou (Path=/auth cobre este endpoint) pertence a
        // uma sessao que o cookie novo vai sobrescrever: ela e substituida, nao deixada orfa.
        httpContext.Request.Cookies.TryGetValue(SessionService.RefreshCookieName, out var previousRefreshToken);
        var issued = await sessions.CreateAsync(user, dek?.Value, previousRefreshToken, cancellationToken);
        if (issued is null)
        {
            // A senha foi trocada enquanto este login acontecia (as credenciais enviadas ja nao valem) ou
            // a sessao recem-criada foi encerrada por outro login simultaneo (teto): nao ha sessao a entregar.
            return Results.Unauthorized();
        }

        sessions.WriteRefreshCookie(httpContext, issued.RefreshToken, issued.Session);

        return Results.Ok(new LoginResponse(issued.AccessToken, issued.AccessTokenExpiresAt));
    }

    /// <summary>Desfaz a DEK pela copia "do dono" (chave derivada da senha); null se o usuario nao tem chave de cofre.</summary>
    private static async Task<SecretBytes?> UnwrapOwnerDekAsync(
        KeytographyDbContext db, Guid userId, string password, CancellationToken cancellationToken)
    {
        var vaultKey = await db.VaultKeys.FirstOrDefaultAsync(k => k.UserId == userId, cancellationToken);
        if (vaultKey is null)
        {
            return null;
        }

        using var ownerKey = new SecretBytes(Argon2IdKdf.DeriveKey(password, vaultKey.Argon2Salt));
        return new SecretBytes(AesGcmCipher.Decrypt(ownerKey.Value, vaultKey.OwnerWrappedDek));
    }

    /// <summary>
    /// Renova o access token a partir do cookie de refresh (rotacionando-o). 401 sem revelar o
    /// motivo (cookie ausente, desconhecido, de sessao revogada/expirada ou reutilizado).
    /// </summary>
    private static async Task<IResult> RefreshAsync(
        HttpContext httpContext,
        IConfiguration configuration,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        if (!AllowedOrigins.IsRequestOriginAllowed(httpContext.Request, configuration))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        httpContext.Request.Cookies.TryGetValue(SessionService.RefreshCookieName, out var refreshToken);
        var result = await sessions.RefreshAsync(refreshToken, cancellationToken);

        if (result.Outcome is SessionService.RefreshOutcome.Invalid or SessionService.RefreshOutcome.ReuseDetected)
        {
            // Nao apaga o cookie: com varias abas, a resposta 401 de uma requisicao antiga pode chegar
            // depois do Set-Cookie de um login novo e o apagaria. O cookie invalido e inofensivo e
            // sai no logout ou na expiracao.
            return Results.Unauthorized();
        }

        if (result.Outcome == SessionService.RefreshOutcome.Rotated)
        {
            sessions.WriteRefreshCookie(httpContext, result.NewRefreshToken!, result.Session!);
        }

        var (accessToken, expiresAt) = sessions.IssueAccessToken(result.User!, result.Session!);
        return Results.Ok(new LoginResponse(accessToken, expiresAt));
    }

    /// <summary>
    /// Encerra a sessao atual (identificada pelo cookie de refresh ou, sem ele, pelo access
    /// token): revoga, remove a DEK dela do cache e apaga o cookie. Idempotente (204 sempre).
    /// </summary>
    private static async Task<IResult> LogoutAsync(
        HttpContext httpContext,
        ClaimsPrincipal principal,
        IConfiguration configuration,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        if (!AllowedOrigins.IsRequestOriginAllowed(httpContext.Request, configuration))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        httpContext.Request.Cookies.TryGetValue(SessionService.RefreshCookieName, out var refreshToken);
        var session = await sessions.FindByRefreshTokenAsync(refreshToken, cancellationToken);
        if (session is null && principal.TryGetSessionId(out var sessionId))
        {
            session = await sessions.FindByIdAsync(sessionId, cancellationToken);
        }

        if (session is not null)
        {
            await sessions.RevokeAsync(session.Id, SessionRevocationReason.Logout, cancellationToken);
        }

        sessions.ClearRefreshCookie(httpContext);
        return Results.NoContent();
    }

    /// <summary>Encerra todas as sessoes do usuario autenticado ("sair de todos os dispositivos").</summary>
    private static async Task<IResult> LogoutAllAsync(
        HttpContext httpContext,
        ClaimsPrincipal principal,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        await sessions.RevokeAllAsync(principal.GetUserId(), SessionRevocationReason.LogoutAll, cancellationToken);
        sessions.ClearRefreshCookie(httpContext);
        return Results.NoContent();
    }

    private static async Task<IResult> ForgotPasswordAsync(
        ForgotPasswordRequest request,
        KeytographyDbContext db,
        EmailTokenIssuer emailTokens,
        CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email, cancellationToken);

        if (user is not null)
        {
            // Acima do teto por hora nada e emitido nem enviado, e a resposta e a mesma (keytography-024).
            await emailTokens.IssueAsync(user, UserTokenPurpose.PasswordReset, invalidatePrevious: false, cancellationToken);
        }

        // Resposta identica exista ou nao o e-mail, para nao revelar quais e-mails estao cadastrados.
        return Results.Ok(new MessageResponse("Se o e-mail existir, um token de redefinição foi enviado."));
    }

    /// <summary>
    /// Reenvia o e-mail de verificacao (keytography-024). Para conta existente e ainda nao verificada emite um token novo
    /// e invalida os anteriores; para qualquer outro caso nao faz nada. A resposta e a mesma em todos os casos.
    /// </summary>
    private static async Task<IResult> ResendVerificationAsync(
        ResendVerificationRequest request,
        KeytographyDbContext db,
        EmailTokenIssuer emailTokens,
        CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email, cancellationToken);

        if (user is { EmailVerified: false })
        {
            await emailTokens.IssueAsync(user, UserTokenPurpose.EmailVerification, invalidatePrevious: true, cancellationToken);
        }

        return Results.Ok(new MessageResponse("Se houver uma conta aguardando confirmação, enviamos um novo e-mail."));
    }

    private static async Task<IResult> ResetPasswordAsync(
        ResetPasswordRequest request,
        KeytographyDbContext db,
        IRecoveryKeyProvider recoveryKeyProvider,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        var newPassword = request.NewPassword ?? string.Empty;
        if (newPassword.Length < 8)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = ["Senha deve ter ao menos 8 caracteres."]
            });
        }

        var token = await db.UserTokens.FirstOrDefaultAsync(
            t => t.Token == request.Token && t.Purpose == UserTokenPurpose.PasswordReset,
            cancellationToken);

        if (token is null || !token.IsValid(DateTimeOffset.UtcNow))
        {
            return Results.BadRequest(new { message = "Token de redefinição inválido ou expirado." });
        }

        var user = await db.Users.FirstAsync(u => u.Id == token.UserId, cancellationToken);
        var vaultKey = await db.VaultKeys.FirstAsync(k => k.UserId == user.Id, cancellationToken);

        // Desfaz a DEK pela copia de recuperacao (chave RSA do sistema) e gera uma nova
        // copia "do dono" cifrada com a chave derivada da nova senha - o mesmo material de
        // DEK e preservado, entao o conteudo ja cifrado do cofre continua legivel (ADR-0001).
        // A derivacao fica fora da transacao para nao segurar a escrita do banco.
        using var dek = new SecretBytes(RsaEnvelope.Unwrap(recoveryKeyProvider.Key, vaultKey.RecoveryWrappedDek));
        var newSalt = Argon2IdKdf.GenerateSalt();
        using var newOwnerKey = new SecretBytes(Argon2IdKdf.DeriveKey(newPassword, newSalt));
        vaultKey.Argon2Salt = newSalt;
        vaultKey.OwnerWrappedDek = AesGcmCipher.Encrypt(newOwnerKey.Value, dek.Value);

        // Uma troca autenticada pode ter concluido depois das leituras acima. O reset prevalece
        // (grava por cima), mas o historico precisa do hash que esta sendo substituido de fato.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var replacedHash = await db.Users.AsNoTracking()
            .Where(u => u.Id == user.Id)
            .Select(u => u.PasswordHash)
            .SingleAsync(cancellationToken);

        db.UserPasswordHistories.Add(new UserPasswordHistory
        {
            UserId = user.Id,
            PasswordHash = replacedHash
        });
        user.PasswordHash = PasswordHasher.Hash(newPassword);
        // Renova o carimbo de seguranca: invalida tambem sessoes criadas por um login concorrente
        // que ja tinha verificado a senha antiga (a lista abaixo nao as enxerga).
        user.SecurityStamp = Guid.NewGuid();
        token.UsedAt = DateTimeOffset.UtcNow;

        // A credencial mudou: nenhuma sessao aberta com a senha antiga continua valendo. A
        // revogacao entra na MESMA transacao da troca de senha (um unico SaveChanges); so as
        // DEKs em memoria sao removidas depois do commit.
        var revokedSessions = await sessions.MarkAllRevokedAsync(user.Id, SessionRevocationReason.PasswordReset, cancellationToken);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        sessions.ForgetDeks(revokedSessions);

        return Results.Ok(new MessageResponse("Senha redefinida com sucesso."));
    }

    /// <summary>
    /// Troca de senha por quem esta logado (ADR-0008): a DEK sai da copia do dono, com a senha atual.
    /// Senha errada e 400 no campo (nunca 401, que o cliente trata como sessao invalida). Grava tudo
    /// em uma transacao, condicionada ao carimbo lido antes de verificar a senha e a sessao ativa.
    /// </summary>
    private static async Task<IResult> ChangePasswordAsync(
        ChangePasswordRequest request,
        ClaimsPrincipal principal,
        KeytographyDbContext db,
        SessionService sessions,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        var currentPassword = request.CurrentPassword ?? string.Empty;
        var newPassword = request.NewPassword ?? string.Empty;
        if (newPassword.Length < 8)
        {
            return InvalidField("newPassword", "Senha deve ter ao menos 8 caracteres.");
        }

        var userId = principal.GetUserId();
        var sessionId = principal.GetSessionId();
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, cancellationToken);
        if (!PasswordHasher.Verify(currentPassword, user.PasswordHash))
        {
            return InvalidField("currentPassword", "Senha atual incorreta.");
        }

        if (newPassword == currentPassword)
        {
            return InvalidField("newPassword", "A nova senha deve ser diferente da atual.");
        }

        var vaultKey = await db.VaultKeys.AsNoTracking().SingleAsync(k => k.UserId == userId, cancellationToken);
        var newSalt = Argon2IdKdf.GenerateSalt();
        byte[] newOwnerWrappedDek;
        try
        {
            using var oldOwnerKey = new SecretBytes(Argon2IdKdf.DeriveKey(currentPassword, vaultKey.Argon2Salt));
            using var dek = new SecretBytes(AesGcmCipher.Decrypt(oldOwnerKey.Value, vaultKey.OwnerWrappedDek));
            using var newOwnerKey = new SecretBytes(Argon2IdKdf.DeriveKey(newPassword, newSalt));
            newOwnerWrappedDek = AesGcmCipher.Encrypt(newOwnerKey.Value, dek.Value);
        }
        catch (CryptographicException)
        {
            // Outra troca ou um reset regravou a chave depois de lermos o usuario; sem isso, e um
            // dado corrompido e a falha segue (nada foi gravado).
            if (await ReadSecurityStampAsync(db, userId, cancellationToken) == user.SecurityStamp)
            {
                throw;
            }

            return await LostPasswordChangeAsync(db, sessionId, cancellationToken);
        }

        var newPasswordHash = PasswordHasher.Hash(newPassword);
        var newStamp = Guid.NewGuid();

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var updated = await db.Users
            .Where(u => u.Id == userId
                        && u.SecurityStamp == user.SecurityStamp
                        && db.UserSessions.Any(s => s.Id == sessionId && s.RevokedAt == null))
            .ExecuteUpdateAsync(set => set
                .SetProperty(u => u.PasswordHash, newPasswordHash)
                .SetProperty(u => u.SecurityStamp, newStamp), cancellationToken);
        if (updated == 0)
        {
            await transaction.RollbackAsync(cancellationToken);
            return await LostPasswordChangeAsync(db, sessionId, cancellationToken);
        }

        await db.VaultKeys
            .Where(k => k.UserId == userId)
            .ExecuteUpdateAsync(set => set
                .SetProperty(k => k.Argon2Salt, newSalt)
                .SetProperty(k => k.OwnerWrappedDek, newOwnerWrappedDek), cancellationToken);
        await db.UserSessions
            .Where(s => s.Id == sessionId)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.SecurityStamp, newStamp), cancellationToken);

        // Um link de redefinicao pedido antes da troca nao pode desfaze-la depois.
        var now = time.GetUtcNow();
        await db.UserTokens
            .Where(t => t.UserId == userId && t.Purpose == UserTokenPurpose.PasswordReset && t.UsedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.UsedAt, (DateTimeOffset?)now), cancellationToken);

        db.UserPasswordHistories.Add(new UserPasswordHistory { UserId = userId, PasswordHash = user.PasswordHash });
        var revokedSessions = await sessions.MarkAllRevokedAsync(
            userId, SessionRevocationReason.PasswordChange, cancellationToken, keptSessionId: sessionId);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        sessions.ForgetDeks(revokedSessions);

        return Results.NoContent();
    }

    /// <summary>Troca que perdeu a disputa: 401 se a sessao foi encerrada, 409 se ela segue valida.</summary>
    private static async Task<IResult> LostPasswordChangeAsync(
        KeytographyDbContext db, Guid sessionId, CancellationToken cancellationToken)
    {
        var active = await db.UserSessions.AsNoTracking()
            .AnyAsync(s => s.Id == sessionId && s.RevokedAt == null, cancellationToken);

        return active
            ? Results.Conflict(new { message = "A senha foi alterada enquanto este pedido era processado." })
            : Results.Unauthorized();
    }

    private static Task<Guid> ReadSecurityStampAsync(KeytographyDbContext db, Guid userId, CancellationToken cancellationToken) =>
        db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.SecurityStamp).SingleAsync(cancellationToken);

    private static IResult InvalidField(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static async Task<IResult> GetMeAsync(ClaimsPrincipal claimsPrincipal, KeytographyDbContext db, CancellationToken cancellationToken)
    {
        var userId = claimsPrincipal.GetUserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        return user is null
            ? Results.NotFound()
            : Results.Ok(new MeResponse(user.Id, user.Login, user.Email, user.Role.ToString()));
    }
}
