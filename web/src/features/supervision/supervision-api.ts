import { api } from '@/api/client'
import type { EntryDetail, EntryListItem } from '@/features/vault/vault-api'

/**
 * Falhas da supervisão. Diferente do cofre próprio, `forbidden` é separado de `notFound`: aqui um
 * 403 significa que o perfil não permite a área, e o que estava na tela não pode continuar nela.
 */
export type SupervisionFailure = 'notFound' | 'forbidden' | 'unauthorized' | 'network' | 'unknown'

export class SupervisionError extends Error {
  readonly failure: SupervisionFailure

  constructor(failure: SupervisionFailure) {
    super(failure)
    this.name = 'SupervisionError'
    this.failure = failure
  }
}

/** O tipo da falha de uma consulta, ou `null` se não há falha. */
export function failureOf(error: unknown): SupervisionFailure | null {
  if (!error) {
    return null
  }
  return error instanceof SupervisionError ? error.failure : 'unknown'
}

type Outcome<T> = { data?: T; response: Response }

function failureFor(status: number): SupervisionFailure {
  if (status === 401) {
    return 'unauthorized'
  }
  if (status === 403) {
    return 'forbidden'
  }
  return status === 404 ? 'notFound' : 'unknown'
}

async function execute<T>(run: () => Promise<Outcome<T>>): Promise<T> {
  let outcome: Outcome<T>
  try {
    outcome = await run()
  } catch {
    throw new SupervisionError('network')
  }
  const { data, response } = outcome
  if (!response.ok) {
    throw new SupervisionError(failureFor(response.status))
  }
  if (data === undefined) {
    throw new SupervisionError('unknown')
  }
  return data
}

/** Somente leitura: a supervisão só faz `GET` nos cofres alheios. */
export function listUserEntries(userId: string): Promise<EntryListItem[]> {
  return execute(() => api.GET('/vault/users/{userId}/entries', { params: { path: { userId } } }))
}

/** Traz a senha decifrada de outro usuário (ver `supervision-queries.ts`). */
export function getUserEntry(userId: string, id: string): Promise<EntryDetail> {
  return execute(() =>
    api.GET('/vault/users/{userId}/entries/{id}', { params: { path: { userId, id } } }),
  )
}

/** Recálculo retroativo de todos os cofres; devolve quantas entradas foram reavaliadas. */
export async function recalculateScores(): Promise<number> {
  const result = await execute(() => api.POST('/vault/password-evaluation/recalculate'))
  // Sem o número não se afirma que o recálculo aconteceu.
  if (typeof result.updatedEntries !== 'number') {
    throw new SupervisionError('unknown')
  }
  return result.updatedEntries
}
