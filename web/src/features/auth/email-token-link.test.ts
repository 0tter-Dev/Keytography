import { describe, expect, it } from 'vitest'
import { EMAIL_TOKEN_PATTERN, tokenFromFragment } from './email-token-link'

const TOKEN = 'A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90'

describe('tokenFromFragment', () => {
  it('aceita exatamente #token= mais 64 caracteres hexadecimais maiúsculos', () => {
    expect(tokenFromFragment(`#token=${TOKEN}`)).toBe(TOKEN)
  })

  it.each([
    ['vazio', ''],
    ['só o prefixo', '#token='],
    ['outro nome', `#code=${TOKEN}`],
    ['sem o #', `token=${TOKEN}`],
    ['curto', `#token=${TOKEN.slice(1)}`],
    ['longo', `#token=${TOKEN}0`],
    ['minúsculas', `#token=${TOKEN.toLowerCase()}`],
    ['fora do hexadecimal', `#token=${'G'.repeat(64)}`],
    ['Unicode', `#token=${'É'.repeat(64)}`],
    ['parâmetro extra depois', `#token=${TOKEN}&x=1`],
    ['parâmetro extra antes', `#x=1&token=${TOKEN}`],
    ['repetido', `#token=${TOKEN}&token=${TOKEN}`],
    ['codificado', `#token=%41${TOKEN.slice(1)}`],
    ['com espaço', `#token=${TOKEN} `],
    ['quebra de linha', `#token=${TOKEN}\n`],
  ])('ignora %s', (_name, hash) => {
    expect(tokenFromFragment(hash)).toBeNull()
  })

  it('usa o mesmo formato que a API emite (32 bytes em hexadecimal maiúsculo)', () => {
    expect(EMAIL_TOKEN_PATTERN.source).toBe('^[0-9A-F]{64}$')
  })
})
