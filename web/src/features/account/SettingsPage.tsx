import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/features/auth/use-current-user'
import { ShortcutsCard } from '@/features/quick-search/ShortcutsCard'
import { AppearanceCard } from '@/features/theme/AppearanceCard'
import { ChangePasswordForm } from './ChangePasswordForm'
import { LogoutAllCard } from './LogoutAllCard'
import { ProfileCard } from './ProfileCard'

/** Configurações: perfil (somente leitura), aparência, atalhos, troca de senha e sessões. */
export function SettingsPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">{t('settings.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('settings.description')}</p>
      </div>
      <ProfileCard user={user} />
      <AppearanceCard login={user?.login} />
      <ShortcutsCard />
      <ChangePasswordForm />
      <LogoutAllCard />
    </div>
  )
}
