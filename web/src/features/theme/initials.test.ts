import { describe, expect, it } from 'vitest'
import { initialsOf } from './initials'

describe('initialsOf', () => {
  it.each([
    ['ana', 'AN'],
    ['ágata', 'ÁG'],
    ['a', 'A'],
    ['j s', 'JS'],
    ['  bia  ', 'BI'],
    ['éva', 'ÉV'], // acento combinante: um caractere só
    ['👩‍👩‍👧 x', '👩‍👩‍👧X'], // emoji composto não é partido
    ['🇧🇷🇵🇹🇦🇴', '🇧🇷🇵🇹'],
    ['​ze', 'ZE'], // largura zero não é visível
    ['​​', ''],
  ])('%j vira %j', (login, initials) => {
    expect(initialsOf(login)).toBe(initials)
  })
})
