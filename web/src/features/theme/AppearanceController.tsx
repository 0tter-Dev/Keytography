import { useEffect } from 'react'
import { APPEARANCE_STORAGE_KEY, applyAppearance } from './appearance'
import { useAppearanceStore } from './theme-store'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/**
 * Mantém data-theme/data-accent do <html> em sincronia com a preferência (e com o SO, no modo
 * system) e traz para esta aba o que outra gravou.
 */
export function AppearanceController() {
  const theme = useAppearanceStore((state) => state.theme)
  const accent = useAppearanceStore((state) => state.accent)

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY)
    const apply = () => applyAppearance(document.documentElement, theme, accent, media.matches)

    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme, accent])

  // O registro é gravado inteiro: sem reler o da outra aba, a próxima escolha feita aqui desfaria a
  // de lá. A releitura não grava (sem eco entre abas). `key: null` é o `localStorage.clear()`.
  useEffect(() => {
    const reload = (event: StorageEvent) => {
      if (event.key === APPEARANCE_STORAGE_KEY || event.key === null) {
        void useAppearanceStore.persist.rehydrate()
      }
    }
    window.addEventListener('storage', reload)
    return () => window.removeEventListener('storage', reload)
  }, [])

  return null
}
