import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { VaultDensity } from '@/features/theme/appearance'
import { formatDateTime } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import type { EntryListItem } from './vault-api'

const TILE =
  'rounded-xl border border-border bg-surface text-surface-foreground transition-colors hover:bg-muted'

/**
 * As entradas ativas no formato escolhido. Só a apresentação muda: mesmos dados, mesma ordem e o
 * mesmo destino. Texto longo sem espaços quebra linha (`wrap-anywhere`) em vez de alargar a página.
 */
export function EntryCollection({
  entries,
  density,
}: {
  entries: EntryListItem[]
  density: VaultDensity
}) {
  const { t } = useTranslation()
  const login = (entry: EntryListItem) => entry.login ?? t('vault.list.noLogin')
  const date = (entry: EntryListItem) => formatDateTime(entry.updatedAt)

  if (density === 'table') {
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-surface text-surface-foreground">
        <table className="w-full table-fixed text-left text-sm wrap-anywhere">
          <caption className="sr-only">{t('vault.title')}</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              {(['title', 'login', 'updatedAt'] as const).map((column) => (
                <th key={column} scope="col" className="p-3 font-medium">
                  {t(`vault.list.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="border-b border-border align-top last:border-0">
                <td>
                  <Link
                    to={`/vault/${entry.id}`}
                    className="block p-3 font-medium underline underline-offset-4 hover:bg-muted focus-visible:-outline-offset-2"
                  >
                    {entry.title}
                  </Link>
                </td>
                <td className="p-3">{login(entry)}</td>
                <td className="p-3 text-muted-foreground">{date(entry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  if (density === 'blocks') {
    return (
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              to={`/vault/${entry.id}`}
              className={cn(
                TILE,
                'flex h-full min-h-20 items-center justify-center p-3 text-center text-sm font-medium wrap-anywhere',
              )}
            >
              {entry.title}
            </Link>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <ul
      className={cn(
        'grid grid-cols-1',
        density === 'cards' ? 'gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'gap-2',
      )}
    >
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link
            to={`/vault/${entry.id}`}
            className={cn(TILE, 'flex h-full flex-col gap-0.5 p-4 wrap-anywhere')}
          >
            <span className="font-medium">{entry.title}</span>
            <span className="text-sm text-muted-foreground">{login(entry)}</span>
            <span className="text-xs text-muted-foreground">
              {t('vault.list.updatedAt', { date: date(entry) })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
