/**
 * Token que a API emite (32 bytes em hexadecimal maiúsculo). O cliente só aceita do fragmento exatamente este
 * formato (keytography-025, ADR-0011): qualquer outro valor é ignorado, sem erro.
 */
export const EMAIL_TOKEN_PATTERN = /^[0-9A-F]{64}$/

/** Começo do fragmento dos links dos e-mails (`/verify-email#token=…`, `/reset-password#token=…`). */
export const TOKEN_FRAGMENT_PREFIX = '#token='

/**
 * Token de um fragmento (`location.hash`), ou `null`. O fragmento inteiro precisa ser `#token=` mais o token no
 * formato esperado: parâmetros extras, valor curto, longo, em minúsculas ou com Unicode não valem.
 */
export function tokenFromFragment(hash: string): string | null {
  if (!hash.startsWith(TOKEN_FRAGMENT_PREFIX)) {
    return null
  }
  const value = hash.slice(TOKEN_FRAGMENT_PREFIX.length)
  return EMAIL_TOKEN_PATTERN.test(value) ? value : null
}
