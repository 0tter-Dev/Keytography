import { useTranslation } from 'react-i18next'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { SelectField } from '@/components/ui/select-field'
import { ACCENTS, DENSITIES, THEME_PREFERENCES } from './appearance'
import { useAppearanceStore } from './theme-store'
import { UserAvatar } from './UserAvatar'

/** Valor da lista para "o avatar acompanha o destaque" (no store é `null`). */
const FOLLOW_ACCENT = 'accent'

/** Preferências de aparência deste navegador: aplicadas e gravadas na hora, sem botão de salvar. */
export function AppearanceCard({ login }: { login: string | undefined }) {
  const { t } = useTranslation()
  const { theme, accent, avatarColor, density, ...set } = useAppearanceStore()
  const accents = ACCENTS.map((value) => ({ value, label: t(`appearance.accents.${value}`) }))

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('appearance.title')}</CardTitle>
        <CardDescription>{t('appearance.description')}</CardDescription>
      </div>
      <SelectField
        label={t('appearance.theme')}
        value={theme}
        options={THEME_PREFERENCES.map((value) => ({
          value,
          label: t(`appearance.themes.${value}`),
        }))}
        onChange={set.setTheme}
      />
      <SelectField
        label={t('appearance.accent')}
        value={accent}
        options={accents}
        onChange={set.setAccent}
      />
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <SelectField
            label={t('appearance.avatarColor')}
            value={avatarColor ?? FOLLOW_ACCENT}
            options={[
              { value: FOLLOW_ACCENT, label: t('appearance.avatarFollowAccent') },
              ...accents,
            ]}
            onChange={(value) => set.setAvatarColor(value === FOLLOW_ACCENT ? null : value)}
          />
        </div>
        {login !== undefined && <UserAvatar login={login} />}
      </div>
      <SelectField
        label={t('appearance.density')}
        value={density}
        options={DENSITIES.map((value) => ({ value, label: t(`appearance.densities.${value}`) }))}
        onChange={set.setDensity}
      />
    </Card>
  )
}
