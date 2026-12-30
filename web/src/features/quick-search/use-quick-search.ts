import { useCallback, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useSessionStore } from '@/features/auth/session-store'
import { focusAlreadyMoved } from '@/lib/focus'

/**
 * Se a busca está aberta. Ela vale só para a conta e a tela em que foi aberta: troca de conta ou
 * navegação (inclusive voltar e avançar) a fecham de vez, e o que foi digitado é descartado.
 */
export function useQuickSearch() {
  const accountVersion = useSessionStore((state) => state.accountVersion)
  const { key } = useLocation()
  const here = `${accountVersion}:${key}`
  const [openedIn, setOpenedIn] = useState<string | null>(null)
  const returnFocusTo = useRef<Element | null>(null)

  // Ajuste durante a renderização: sem ele, voltar à mesma entrada do histórico reabriria a busca.
  if (openedIn !== null && openedIn !== here) {
    setOpenedIn(null)
  }

  const show = useCallback(() => {
    returnFocusTo.current = document.activeElement
    setOpenedIn(here)
  }, [here])

  const close = useCallback(() => setOpenedIn(null), [])

  /** O diálogo não tem botão que o abre (também abre por tecla): o foco volta a quem o tinha. */
  const restoreFocus = useCallback((event: Event) => {
    event.preventDefault()
    // Escolher uma entrada navega e leva o foco ao conteúdo da tela nova: não o tira de lá.
    if (focusAlreadyMoved()) {
      return
    }
    const target = returnFocusTo.current
    if (target instanceof HTMLElement && target.isConnected) {
      target.focus()
    }
  }, [])

  return { open: openedIn === here, show, close, restoreFocus }
}
