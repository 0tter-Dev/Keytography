import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { isMac } from './shortcuts'

/** Abre a busca por clique ou toque. `compact`: só o ícone (barra superior e menu recolhido). */
export function SearchButton({
  compact = false,
  className,
  onClick,
}: {
  compact?: boolean
  className?: string
  onClick: () => void
}) {
  const { t } = useTranslation()
  const mac = isMac()

  return (
    <Button
      variant={compact ? 'ghost' : 'outline'}
      size={compact ? 'icon' : 'default'}
      aria-label={compact ? t('search.button') : undefined}
      aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
      className={cn(!compact && 'justify-start', className)}
      onClick={onClick}
    >
      <Search aria-hidden="true" />
      {!compact && (
        <>
          {t('search.button')}
          <kbd aria-hidden="true" className="ml-auto text-xs text-muted-foreground">
            {mac ? '⌘K' : 'Ctrl+K'}
          </kbd>
        </>
      )}
    </Button>
  )
}
