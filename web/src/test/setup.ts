import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach } from 'vitest'
import { resetClientRuntime } from '@/api/client'
import { resetSecretClipboard } from '@/lib/secret-clipboard'
import { resetSessionRuntime } from '@/features/auth/session'
import { useSessionStore } from '@/features/auth/session-store'
import { useAppearanceStore } from '@/features/theme/theme-store'
import '@/i18n'

afterEach(() => {
  cleanup()
  toast.dismiss() // o estado dos avisos (sonner) é global: não pode vazar para o próximo teste
  // Antes de limpar o storage: repor o estado grava.
  useAppearanceStore.setState(useAppearanceStore.getInitialState(), true)
  localStorage.clear()
  sessionStorage.clear()
  // Estado inicial de verdade (inclui `restored: false`): cada teste começa como uma aba recém-aberta.
  useSessionStore.setState(useSessionStore.getInitialState(), true)
  // Chamadas em voo de um teste (ex.: um que falhou no meio) não podem vazar para o seguinte.
  resetSessionRuntime()
  resetClientRuntime()
  resetSecretClipboard()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-accent')
})

// jsdom não calcula layout: a lista da busca (`cmdk`) usa estas duas APIs.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.scrollIntoView ??= () => {}

// jsdom não implementa matchMedia; por padrão simulamos "sistema = claro". Atribuído direto, e não
// com `vi.stubGlobal`, para sobreviver ao `vi.unstubAllGlobals()` dos testes.
window.matchMedia ??= (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }) as MediaQueryList
