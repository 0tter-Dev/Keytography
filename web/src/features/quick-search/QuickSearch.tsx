import { Command } from 'cmdk'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { VaultLoadError } from '@/features/vault/VaultLoadError'
import { VaultLoading } from '@/features/vault/VaultLoading'
import { useEntries } from '@/features/vault/vault-queries'
import { filterEntries } from './filter-entries'

type QuickSearchProps = {
  open: boolean
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}

/** Busca rápida nas entradas ativas do próprio cofre. Nada do que se digita é guardado. */
export function QuickSearch({ open, onClose, onCloseAutoFocus }: QuickSearchProps) {
  const { t } = useTranslation()

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        className="top-[10dvh] max-h-[80dvh] max-w-lg translate-y-0 gap-3 p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <DialogTitle className="text-sm font-semibold">{t('search.title')}</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon" aria-label={t('search.close')}>
              <X />
            </Button>
          </DialogClose>
        </div>
        {/* Só existe com o diálogo aberto: fechar descarta o texto, e só então a lista é pedida. */}
        <SearchResults />
      </DialogContent>
    </Dialog>
  )
}

/**
 * Usa só a lista do cofre (título, login e data): nunca o detalhe, que traz a senha. Os avisos ficam
 * fora do `Command`, que captura o `Enter` e impediria acionar o "tentar novamente" pelo teclado.
 */
function SearchResults() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const entries = useEntries()
  const [term, setTerm] = useState('')
  const matches = filterEntries(entries.data ?? [], term)

  return (
    <>
      <Command
        label={t('search.label')}
        shouldFilter={false}
        // Ctrl+K é o atalho que abre a busca: não pode também mover a seleção.
        vimBindings={false}
        loop
        className="flex min-h-0 flex-col gap-2"
      >
        <Command.Input asChild value={term} onValueChange={setTerm}>
          {/* Sem `autoFocus`, o foco cairia no botão de fechar, que vem antes. */}
          <Input autoFocus placeholder={t('search.placeholder')} />
        </Command.Input>
        <Command.List label={t('search.results')} className="min-h-0 overflow-y-auto">
          {matches.map((entry) => (
            <Command.Item
              key={entry.id}
              value={entry.id}
              // A navegação fecha a busca (ver `use-quick-search.ts`).
              onSelect={() => void navigate(`/vault/${entry.id}`)}
              className="group flex cursor-pointer flex-col gap-0.5 rounded-md px-3 py-2 text-sm wrap-anywhere data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground"
            >
              <span className="font-medium">{entry.title}</span>
              <span className="text-muted-foreground group-data-[selected=true]:text-primary-foreground">
                {entry.login ?? t('vault.list.noLogin')}
              </span>
            </Command.Item>
          ))}
        </Command.List>
      </Command>

      {entries.isPending ? (
        <VaultLoading rows={2} />
      ) : !entries.data ? (
        <VaultLoadError onRetry={() => void entries.refetch()} />
      ) : matches.length === 0 ? (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          {entries.data.length === 0 ? t('search.empty') : t('search.noResults')}
        </p>
      ) : null}
    </>
  )
}
