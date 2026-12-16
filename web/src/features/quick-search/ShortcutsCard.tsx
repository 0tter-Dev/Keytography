import { useTranslation } from 'react-i18next'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { CheckboxField } from '@/components/ui/checkbox-field'
import { useAppearanceStore } from '@/features/theme/theme-store'
import { isMac } from './shortcuts'

/** Os atalhos de teclado e a opção de desligar os de uma tecla (WCAG 2.1.4). */
export function ShortcutsCard() {
  const { t } = useTranslation()
  const enabled = useAppearanceStore((state) => state.singleKeyShortcuts)
  const setEnabled = useAppearanceStore((state) => state.setSingleKeyShortcuts)
  const chord = isMac() ? '⌘K' : 'Ctrl+K'
  const shortcuts = [
    [chord, t('shortcuts.search')],
    ['/', t('shortcuts.search')],
    ['n', t('shortcuts.newEntry')],
  ] as const

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('shortcuts.title')}</CardTitle>
        <CardDescription>{t('shortcuts.description')}</CardDescription>
      </div>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm">
        {shortcuts.map(([keys, action]) => (
          <div key={keys} className="contents">
            <dt>
              <kbd className="rounded-md border border-border px-2 py-0.5 text-xs">{keys}</kbd>
            </dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      <CheckboxField
        label={t('shortcuts.singleKeys')}
        checked={enabled}
        onChange={(event) => setEnabled(event.target.checked)}
      />
      <p className="text-xs text-muted-foreground">{t('shortcuts.singleKeysHint', { chord })}</p>
    </Card>
  )
}
