import { Eye, Home, Settings, Vault, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useSessionStore } from '@/features/auth/session-store'
import { cn } from '@/lib/utils'

type NavItem = {
  key: 'home' | 'vault' | 'supervision' | 'settings'
  icon: LucideIcon
  to: string
  /** Só aparece para quem a API diz ser `Admin` (o controle de acesso em si é da API). */
  adminOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { key: 'home', icon: Home, to: '/' },
  { key: 'vault', icon: Vault, to: '/vault' },
  { key: 'supervision', icon: Eye, to: '/supervision', adminOnly: true },
  { key: 'settings', icon: Settings, to: '/settings' },
]

const itemClasses =
  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors'

type NavListProps = {
  /** Esconde os rótulos visualmente (sidebar recolhida) sem remover do leitor de tela. */
  collapsed?: boolean
  onNavigate?: () => void
}

export function NavList({ collapsed = false, onNavigate }: NavListProps) {
  const { t } = useTranslation()
  const isAdmin = useSessionStore((state) => state.user?.role === 'Admin')

  return (
    <nav aria-label={t('nav.label')}>
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map(({ key, icon: Icon, to }) => {
          const label = <span className={cn(collapsed && 'sr-only')}>{t(`nav.${key}`)}</span>

          return (
            <li key={key}>
              <NavLink
                to={to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    itemClasses,
                    isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )
                }
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
