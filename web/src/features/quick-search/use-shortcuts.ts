import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAppearanceStore } from '@/features/theme/theme-store'
import { isMac, shortcutFor } from './shortcuts'

/** Liga os atalhos de teclado da área autenticada enquanto o componente está montado. */
export function useShortcuts({
  searchOpen,
  onSearch,
}: {
  searchOpen: boolean
  onSearch: () => void
}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const singleKeys = useAppearanceStore((state) => state.singleKeyShortcuts)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = shortcutFor(event, {
        pathname,
        singleKeys,
        searchOpen,
        dialogOpen: document.querySelector('[role="dialog"], [role="alertdialog"]') !== null,
        mac: isMac(),
      })
      if (action === null) {
        return
      }
      event.preventDefault()
      if (action === 'open-search') {
        onSearch()
      } else if (action === 'new-entry') {
        navigate('/vault/new')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pathname, singleKeys, searchOpen, onSearch, navigate])
}
