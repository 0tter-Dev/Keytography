import { ChevronsLeft, ChevronsRight, Menu, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { useRouteTitle } from '@/app/route-title'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { UserMenu } from '@/features/auth/UserMenu'
import { QuickSearch } from '@/features/quick-search/QuickSearch'
import { SearchButton } from '@/features/quick-search/SearchButton'
import { useQuickSearch } from '@/features/quick-search/use-quick-search'
import { useShortcuts } from '@/features/quick-search/use-shortcuts'
import { cn } from '@/lib/utils'
import { Emblem, Wordmark } from './Brand'
import { NavList } from './NavList'
import { SkipLink } from './SkipLink'
import { useFocusMainOnNavigate } from './use-focus-main'

const MAIN_ID = 'conteudo-principal'

/**
 * Casca da aplicação: sidebar recolhível no desktop (md+) e barra superior com menu
 * hambúrguer + drawer no mobile. O conteúdo principal é focável só por programa: o link de pular e
 * a troca de tela levam o foco a ele.
 */
export function AppShell() {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  useRouteTitle()
  useFocusMainOnNavigate(mainRef)
  const search = useQuickSearch()
  useShortcuts({ searchOpen: search.open, onSearch: search.show })

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <SkipLink target={mainRef} targetId={MAIN_ID} />
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-surface px-4 py-3 md:hidden">
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('nav.openMenu')}>
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent aria-describedby={undefined}>
            <div className="flex items-center justify-between">
              <SheetTitle asChild>
                <span>
                  <Wordmark />
                </span>
              </SheetTitle>
              <SheetClose asChild>
                <Button variant="ghost" size="icon" aria-label={t('nav.closeMenu')}>
                  <X />
                </Button>
              </SheetClose>
            </div>
            <SheetDescription className="sr-only">{t('app.tagline')}</SheetDescription>
            <NavList onNavigate={() => setDrawerOpen(false)} />
            <div className="mt-auto">
              <UserMenu onNavigate={() => setDrawerOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
        <Wordmark />
        <SearchButton compact className="ml-auto" onClick={search.show} />
      </header>

      <aside
        className={cn(
          'hidden shrink-0 flex-col gap-4 border-r border-border bg-surface p-3 transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-dvh md:self-start md:overflow-y-auto',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className={cn('flex items-center px-1', collapsed ? 'justify-center' : 'px-3')}>
          {collapsed ? <Emblem /> : <Wordmark />}
        </div>
        <SearchButton
          compact={collapsed}
          className={cn(collapsed && 'self-center')}
          onClick={search.show}
        />
        <NavList collapsed={collapsed} />
        <div className="mt-auto flex flex-col gap-2">
          <UserMenu collapsed={collapsed} />
          <Button
            variant="ghost"
            size="icon"
            className="self-end"
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </Button>
        </div>
      </aside>

      <main
        ref={mainRef}
        id={MAIN_ID}
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col gap-6 p-4 outline-none md:p-8"
      >
        <Outlet />
      </main>

      <QuickSearch
        open={search.open}
        onClose={search.close}
        onCloseAutoFocus={search.restoreFocus}
      />
    </div>
  )
}
