import { useTranslation } from 'react-i18next'
import { Card, CardTitle } from '@/components/ui/card'
import type { CurrentUser } from '@/features/auth/session-store'
import { CopyButton } from '@/features/vault/CopyButton'

/** Dados da conta (`GET /auth/me`), somente leitura. */
export function ProfileCard({ user }: { user: CurrentUser | null }) {
  const { t } = useTranslation()

  const role = (value: string) =>
    value === 'Admin'
      ? t('settings.profile.roles.admin')
      : value === 'Member'
        ? t('settings.profile.roles.member')
        : value

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle>{t('settings.profile.title')}</CardTitle>
      {user ? (
        <dl className="flex flex-col gap-3">
          {[
            [t('settings.profile.login'), user.login],
            [t('settings.profile.email'), user.email],
            [t('settings.profile.role'), role(user.role)],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
          {/* O `Admin` precisa deste ID para supervisionar o cofre: não há diretório de usuários. */}
          <div className="flex flex-col gap-0.5">
            <dt className="text-sm text-muted-foreground">{t('settings.profile.accountId')}</dt>
            <dd className="flex items-center gap-2">
              <span className="min-w-0 flex-1 break-all">{user.id}</span>
              <CopyButton what={t('settings.profile.accountId')} value={user.id} />
            </dd>
          </div>
        </dl>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t('settings.profile.loading')}
        </p>
      )}
    </Card>
  )
}
