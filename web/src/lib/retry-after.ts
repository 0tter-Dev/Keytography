/** Maior espera aceita: o limite da API é de até 24 h (`RateLimiting:*:WindowSeconds`). */
const MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60

/**
 * Lê o `Retry-After` de uma resposta `429`. A API envia segundos inteiros; qualquer outra forma (data HTTP,
 * texto, zero, negativo, fora do teto) é ignorada, e a tela mostra a mensagem sem tempo.
 */
export function parseRetryAfter(headers: Headers): number | undefined {
  const value = headers.get('Retry-After')?.trim()
  if (!value || !/^\d+$/.test(value)) {
    return undefined
  }
  const seconds = Number(value)
  return seconds >= 1 && seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : undefined
}

/** Minutos a esperar, arredondados para cima (no mínimo 1); `undefined` quando o servidor não disse. */
export function retryAfterMinutes(seconds: number | undefined): number | undefined {
  return seconds === undefined ? undefined : Math.max(1, Math.ceil(seconds / 60))
}
