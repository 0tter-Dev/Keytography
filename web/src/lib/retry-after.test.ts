import { describe, expect, it } from 'vitest'
import { parseRetryAfter, retryAfterMinutes } from './retry-after'

const headers = (value?: string) => new Headers(value === undefined ? {} : { 'Retry-After': value })

describe('parseRetryAfter', () => {
  it('lê segundos inteiros', () => {
    expect(parseRetryAfter(headers('120'))).toBe(120)
    expect(parseRetryAfter(headers(' 45 '))).toBe(45)
  })

  it.each(['', '0', '-5', '1.5', 'abc', 'Wed, 21 Oct 2026 07:28:00 GMT', '86401', '1e3'])(
    'ignora o valor %j',
    (value) => {
      expect(parseRetryAfter(headers(value))).toBeUndefined()
    },
  )

  it('sem o cabeçalho, não há tempo', () => {
    expect(parseRetryAfter(headers())).toBeUndefined()
  })
})

describe('retryAfterMinutes', () => {
  it('arredonda para cima e nunca passa de 1 para baixo', () => {
    expect(retryAfterMinutes(1)).toBe(1)
    expect(retryAfterMinutes(60)).toBe(1)
    expect(retryAfterMinutes(61)).toBe(2)
    expect(retryAfterMinutes(900)).toBe(15)
  })

  it('sem segundos, sem minutos', () => {
    expect(retryAfterMinutes(undefined)).toBeUndefined()
  })
})
