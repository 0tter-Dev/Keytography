import { useRef } from 'react'

/**
 * Um envio por vez (ADR-0007, item 8): enquanto a ação não termina, um novo disparo não a executa
 * de novo. A trava é uma `ref` porque o estado da tela (`isPending`, botão desabilitado) só muda na
 * renderização seguinte, e dois disparos podem chegar antes dela. O disparo repetido recebe a mesma
 * promessa, para quem espera por ele (o `isSubmitting` do React Hook Form) esperar até o fim.
 */
export function useSingleFlight<Args extends unknown[]>(action: (...args: Args) => Promise<void>) {
  const inFlight = useRef<Promise<void> | null>(null)

  return (...args: Args): Promise<void> => {
    inFlight.current ??= action(...args).finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }
}
