import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { VaultLoadError } from '@/features/vault/VaultLoadError'
import { VaultLoading } from '@/features/vault/VaultLoading'
import { formatDateTime } from '@/lib/format-date'
import { SupervisionNotice } from './SupervisionNotice'
import { failureOf } from './supervision-api'
import { useUserEntries } from './supervision-queries'
import { isId } from './user-id'

/** Lista somente leitura do cofre de outro usuário (título, login e data; sem segredo). */
export function SupervisedVaultPage() {
  const { userId = '' } = useParams()
  // Um endereço digitado à mão com ID malformado não chega a virar chamada.
  return isId(userId) ? <SupervisedVault userId={userId} /> : <SupervisionNotice kind="invalidId" />
}

function SupervisedVault({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const entries = useUserEntries(userId)

  // Sem permissão, nada do que já foi carregado continua na tela.
  if (failureOf(entries.error) === 'forbidden') {
    return <SupervisionNotice kind="forbidden" />
  }
  if (!entries.data && failureOf(entries.error) === 'notFound') {
    return <SupervisionNotice kind="userNotFound" />
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">{t('supervision.vault.title')}</h1>
        <p className="break-all text-sm text-muted-foreground">
          {t('supervision.vault.readOnly', { id: userId })}
        </p>
      </div>

      {entries.isPending ? (
        <VaultLoading />
      ) : !entries.data ? (
        <VaultLoadError onRetry={() => void entries.refetch()} />
      ) : entries.data.length === 0 ? (
        <Card>
          <CardDescription>{t('supervision.vault.empty')}</CardDescription>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.data.map((entry) => (
            <li key={entry.id}>
              <Link
                to={`/supervision/${userId}/entries/${entry.id}`}
                className="flex flex-col gap-0.5 rounded-xl border border-border bg-surface p-4 text-surface-foreground transition-colors hover:bg-muted"
              >
                <span className="font-medium wrap-anywhere">{entry.title}</span>
                <span className="text-sm text-muted-foreground wrap-anywhere">
                  {entry.login ?? t('vault.list.noLogin')}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t('vault.list.updatedAt', { date: formatDateTime(entry.updatedAt) })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link to="/supervision">{t('supervision.back')}</Link>
      </Button>
    </div>
  )
}
