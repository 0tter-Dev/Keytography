using Keytography.Domain;

namespace Keytography.Tests;

/// <summary>keytography-024, invariante 8: so um unico endereco simples vale no cadastro e no remetente.</summary>
public class EmailAddressValidatorTests
{
    [Theory]
    [InlineData("ana@example.com")]
    [InlineData("ana.silva+cofre@sub.example.com.br")]
    [InlineData("a@b.co")]
    public void A_single_plain_address_is_valid(string address) =>
        Assert.True(EmailAddressValidator.IsValid(address));

    public static TheoryData<string?> HostileOrMalformedAddresses() => new()
    {
        null,
        "",
        "sem-arroba.example.com",
        "@example.com",
        "ana@",
        "ana@@example.com",
        "ana@exa@mple.com",
        "ana@example",
        "ana@.example.com",
        "ana@example.com.",
        "ana@exa..mple.com",
        ".ana@example.com",
        "ana.@example.com",
        "an..a@example.com",
        "ana @example.com",
        "ana@exam ple.com",
        " ana@example.com",
        "ana@example.com\r\nBcc: vitima@example.com",
        "ana@example.com\nBcc: vitima@example.com",
        "ana@example.com\tx",
        "ana\0@example.com",
        "ana@example.com, outra@example.com",
        "ana@example.com; outra@example.com",
        "Ana Silva <ana@example.com>",
        "\"ana\"@example.com",
        "(ana)@example.com",
        "ana@[127.0.0.1]",
        "ana@example.com\u2028x",
        new string('a', 65) + "@example.com",
        new string('a', 250) + "@example.com"
    };

    [Theory]
    [MemberData(nameof(HostileOrMalformedAddresses))]
    public void Anything_that_is_not_a_single_plain_address_is_refused(string? address) =>
        Assert.False(EmailAddressValidator.IsValid(address));

    [Fact]
    public void The_length_limit_is_254_characters()
    {
        var local = new string('a', 64);
        var atLimit = local + "@" + new string('b', 254 - 64 - 1 - 4) + ".com";
        Assert.Equal(254, atLimit.Length);

        Assert.True(EmailAddressValidator.IsValid(atLimit));
        Assert.False(EmailAddressValidator.IsValid(atLimit + "m"));
    }
}
