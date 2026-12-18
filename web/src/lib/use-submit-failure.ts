import { useCallback, useState } from 'react'

/**
 * Falha do último envio de um formulário. Além da falha, devolve `attempt`, que sobe a cada falha
 * nova: usado como `key` do aviso de erro, faz o aviso ser montado de novo (e o foco voltar a ele)
 * também quando a mesma falha se repete.
 */
export function useSubmitFailure<T>() {
  const [state, setState] = useState<{ failure: T | null; attempt: number }>({
    failure: null,
    attempt: 0,
  })
  const setFailure = useCallback(
    (failure: T | null) =>
      setState((current) => ({
        failure,
        attempt: failure === null ? current.attempt : current.attempt + 1,
      })),
    [],
  )
  return { failure: state.failure, attempt: state.attempt, setFailure }
}
