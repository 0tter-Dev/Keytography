import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CopyButton } from '@/features/vault/CopyButton'
import { PasswordStrength } from '@/features/vault/PasswordStrength'
import { SecretValue } from '@/features/vault/SecretValue'
import { VaultLoadError } from '@/features/vault/VaultLoadError'
import { VaultLoading } from '@/features/vault/VaultLoading'
import { formatDateTime } from '@/lib/format-date'
import { SupervisionNotice } from './SupervisionNotice'
import { failureOf } from './supervision-api'
import { useUserEntry } from './supervision-queries'
import { isId } from './user-id'

/** Detalhe somente leitura de uma entrada de outro usuário: nenhum controle de escrita. */
export function SupervisedEntryPage() {
  const { userId = '', entryId = '' } = useParams()

  if (!isId(userId)) {
    return <SupervisionNotice kind="invalidId" />
  }
  if (!isId(entryId)) {
    return <SupervisionNotice kind="entryNotFound" />
  }
  // Trocar de entrada passa pelo carregamento (nada fica em cache), o que volta a ocultar a senha.
  return <SupervisedEntry userId={userId} entryId={entryId} />
}

function SupervisedEntry({ userId, entryId }: { userId: string; entryId: string }) {
  const { t } = useTranslation()
  const entry = useUserEntry(userId, entryId)

  if (failureOf(entry.error) === 'forbidden') {
    return <SupervisionNotice kind="forbidden" />
  }
  if (entry.isPending) {
    return <VaultLoading rows={4} />
  }
  if (!entry.data) {
    return failureOf(entry.error) === 'notFound' ? (
      <SupervisionNotice kind="entryNotFound" />
    ) : (
      <VaultLoadError heading onRetry={() => void entry.refetch()} />
    )
  }

  const {
    title,
    login,
    password,
    additionalFields,
    createdAt,
    updatedAt,
    passwordScore,
    passwordScoreDetail,
  } = entry.data
  const fieldRows = Object.entries(additionalFields ?? {})

  return (
    <Card className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="min-w-0 text-lg font-semibold tracking-tight wrap-anywhere">{title}</h1>
        <p className="break-all text-sm text-muted-foreground">
          {t('supervision.vault.readOnly', { id: userId })}
        </p>
      </div>

      {login && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t('vault.form.fields.login')}</span>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-sm wrap-anywhere">{login}</span>
            <CopyButton what={t('vault.form.fields.login').toLowerCase()} value={login} />
          </div>
        </div>
      )}

      <SecretValue label={t('vault.form.fields.password')} value={password} />

      <PasswordStrength score={passwordScore} detail={passwordScoreDetail} />

      {fieldRows.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">{t('vault.detail.additionalFields')}</h2>
          <dl className="flex flex-col gap-1 text-sm">
            {fieldRows.map(([name, value]) => (
              <div key={name} className="flex gap-2">
                <dt className="min-w-0 font-medium wrap-anywhere">{name}:</dt>
                <dd className="min-w-0 wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        {t('vault.detail.createdAt', { date: formatDateTime(createdAt) })} ·{' '}
        {t('vault.detail.updatedAt', { date: formatDateTime(updatedAt) })}
      </p>

      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link to={`/supervision/${userId}`}>{t('supervision.vault.backToList')}</Link>
      </Button>
    </Card>
  )
}
