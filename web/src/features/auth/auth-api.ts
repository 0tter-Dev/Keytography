import { api } from '@/api/client'
import { parseRetryAfter } from '@/lib/retry-after'

/** Falhas de autenticação que a interface sabe explicar (cada uma tem um texto em `auth.errors`). */
export type AuthFailure =
  | 'invalidCredentials'
  | 'emailNotVerified'
  | 'conflict'
  | 'invalidToken'
  | 'invalidInput'
  /** `429` do limite de tentativas: nunca é credencial inválida nem falha de rede, e não mexe na sessão. */
  | 'rateLimited'
  | 'network'
  | 'unknown'

/** Falha explicada: o tipo e, no limite de tentativas, quanto esperar (`Retry-After`, em segundos). */
export type AuthFailureInfo = { kind: AuthFailure; retryAfterSeconds?: number }

export type AuthResult<T> = { ok: true; data: T } | { ok: false; failure: AuthFailureInfo }

type Outcome<T> = { data?: T; response: Response }

async function run<T>(
  call: () => Promise<Outcome<T>>,
  failureFor: (status: number) => AuthFailure,
): Promise<AuthResult<T>> {
  try {
    const { data, response } = await call()
    if (response.ok && data !== undefined) {
      return { ok: true, data }
    }
    if (response.status === 429) {
      return {
        ok: false,
        failure: { kind: 'rateLimited', retryAfterSeconds: parseRetryAfter(response.headers) },
      }
    }
    return { ok: false, failure: { kind: failureFor(response.status) } }
  } catch {
    return { ok: false, failure: { kind: 'network' } }
  }
}

export function login(body: { login: string; password: string }) {
  return run(
    // `credentials: 'include'`: sem ele o navegador ignora o Set-Cookie do refresh (origens diferentes).
    () => api.POST('/auth/login', { body, credentials: 'include' }),
    (status) =>
      status === 401 ? 'invalidCredentials' : status === 403 ? 'emailNotVerified' : 'unknown',
  )
}

export function register(body: { login: string; email: string; password: string }) {
  return run(
    () => api.POST('/auth/register', { body }),
    (status) => (status === 409 ? 'conflict' : status === 400 ? 'invalidInput' : 'unknown'),
  )
}

export function verifyEmail(body: { token: string }) {
  return run(
    () => api.POST('/auth/verify-email', { body }),
    (status) => (status === 400 ? 'invalidToken' : 'unknown'),
  )
}

/** Reenvio da verificação: a API responde `200` igual para qualquer e-mail; só `429` e falha de rede diferem. */
export function resendVerification(body: { email: string }) {
  return run(
    () => api.POST('/auth/resend-verification', { body }),
    () => 'unknown',
  )
}

export function forgotPassword(body: { email: string }) {
  return run(
    () => api.POST('/auth/forgot-password', { body }),
    () => 'unknown',
  )
}

export function resetPassword(body: { token: string; newPassword: string }) {
  return run(
    () => api.POST('/auth/reset-password', { body }),
    // 400 é token inválido/expirado (a senha já foi validada no cliente).
    (status) => (status === 400 ? 'invalidToken' : 'unknown'),
  )
}
