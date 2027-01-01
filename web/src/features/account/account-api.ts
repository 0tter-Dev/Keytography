import { api } from '@/api/client'
import { parseRetryAfter } from '@/lib/retry-after'

/** Falhas da troca de senha que a tela sabe explicar (textos em `settings.password.errors`). */
export type PasswordChangeFailure =
  | 'wrongCurrent'
  | 'rejected'
  | 'conflict'
  | 'unauthorized'
  /** `429` do limite de tentativas: a senha atual nem chegou a ser verificada, e nada foi alterado. */
  | 'rateLimited'
  /** Sem resposta que diga o que aconteceu: a senha PODE ter sido alterada. */
  | 'uncertain'
  | 'unknown'

/** Falha explicada: o tipo e, no limite de tentativas, quanto esperar (`Retry-After`, em segundos). */
export type PasswordChangeFailureInfo = { kind: PasswordChangeFailure; retryAfterSeconds?: number }

export type PasswordChangeResult = { ok: true } | { ok: false; failure: PasswordChangeFailureInfo }

/**
 * `POST /auth/change-password`. Chamada direta, sem cache de consultas nem de mutações: as senhas
 * só existem no formulário e no corpo da requisição (ADR-0007).
 */
export async function changePassword(body: {
  currentPassword: string
  newPassword: string
}): Promise<PasswordChangeResult> {
  try {
    const { response, error } = await api.POST('/auth/change-password', { body })
    if (response.ok) {
      return { ok: true }
    }
    if (response.status === 429) {
      return {
        ok: false,
        failure: { kind: 'rateLimited', retryAfterSeconds: parseRetryAfter(response.headers) },
      }
    }
    return { ok: false, failure: { kind: failureFor(response.status, error) } }
  } catch {
    return { ok: false, failure: { kind: 'uncertain' } }
  }
}

function failureFor(status: number, error: unknown): PasswordChangeFailure {
  if (status === 400) {
    // Senha atual errada é um erro de campo, e não 401: o 401 é sempre sobre a sessão.
    const fields = (error as { errors?: Record<string, unknown> } | undefined)?.errors
    if (fields?.currentPassword) {
      return 'wrongCurrent'
    }
    return fields?.newPassword ? 'rejected' : 'unknown'
  }
  if (status === 409) {
    return 'conflict'
  }
  if (status === 401) {
    return 'unauthorized'
  }
  // 5xx inclui gateway que desistiu de esperar: não dá para saber se a troca foi aplicada.
  return status >= 500 ? 'uncertain' : 'unknown'
}
