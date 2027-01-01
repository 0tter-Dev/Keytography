namespace Keytography.Domain;

/// <summary>
/// Validador estrito de endereco de e-mail (keytography-024), usado no cadastro e antes de montar a mensagem:
/// um unico endereco, sem nome de exibicao, sem lista, sem espaco nem caractere de controle.
/// Nao pretende cobrir toda a RFC 5322; recusa o que nao e um endereco simples.
/// </summary>
public static class EmailAddressValidator
{
    public const int MaxLength = 254;
    public const int MaxLocalPartLength = 64;

    private const string ForbiddenCharacters = "<>,;:\"()[]\\";

    public static bool IsValid(string? address)
    {
        if (string.IsNullOrEmpty(address) || address.Length > MaxLength)
        {
            return false;
        }

        foreach (var character in address)
        {
            if (char.IsControl(character) || char.IsWhiteSpace(character) || ForbiddenCharacters.Contains(character))
            {
                return false;
            }
        }

        var at = address.IndexOf('@');
        if (at <= 0 || at != address.LastIndexOf('@'))
        {
            return false;
        }

        var local = address[..at];
        var domain = address[(at + 1)..];
        if (local.Length > MaxLocalPartLength
            || local.StartsWith('.') || local.EndsWith('.') || local.Contains("..", StringComparison.Ordinal))
        {
            return false;
        }

        return domain.Contains('.')
            && !domain.StartsWith('.') && !domain.EndsWith('.') && !domain.Contains("..", StringComparison.Ordinal);
    }
}
