import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { useSessionStore } from '@/features/auth/session-store'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { APPEARANCE_STORAGE_KEY } from './appearance'
import { AppearanceController } from './AppearanceController'
import { useAppearanceStore } from './theme-store'

const { appearance, nav, settings } = ptBR
const ME = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Member' }
const BIA = { id: 'u2', login: 'bia', email: 'bia@example.com', role: 'Member' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function openSettings(me: typeof ME = ME) {
  signInForTest('jwt-da-ana', undefined, me)
  stubApi({
    'GET /auth/me': { body: me },
    'GET /health': { body: { status: 'healthy', checks: [] } },
  })
  render(<AppearanceController />)
  return renderRoutes(routes, '/settings')
}

const select = (name: string) => screen.getByRole('combobox', { name })
const choose = (name: string, value: string) => userEvent.selectOptions(select(name), value)
const avatars = (scope: ParentNode = document) =>
  Array.from(scope.querySelectorAll<HTMLElement>('[data-slot="avatar"]'))
const record = () => JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY)!).state
const preferences = () => {
  const { theme, accent, avatarColor, density, singleKeyShortcuts } = useAppearanceStore.getState()
  return { theme, accent, avatarColor, density, singleKeyShortcuts }
}
const DEFAULTS = {
  theme: 'system',
  accent: 'green',
  avatarColor: null,
  density: 'list',
  singleKeyShortcuts: true,
}

/** O que uma recarga faz: memória no padrão e o registro que ficou gravado. */
async function reload() {
  const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY)!
  await act(async () => {
    useAppearanceStore.setState(useAppearanceStore.getInitialState(), true)
    localStorage.setItem(APPEARANCE_STORAGE_KEY, saved)
    await useAppearanceStore.persist.rehydrate()
  })
}

/** Outra aba gravou o registro (o navegador avisa as demais com o evento `storage`). */
async function otherTabWrites(state: Record<string, unknown>) {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ state, version: 0 }))
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }))
  })
}

describe('preferências na tela de configurações', () => {
  it('oferece todas as opções pelo nome', () => {
    openSettings()

    for (const [name, options] of [
      [appearance.theme, Object.values(appearance.themes)],
      [appearance.accent, Object.values(appearance.accents)],
      [
        appearance.avatarColor,
        [appearance.avatarFollowAccent, ...Object.values(appearance.accents)],
      ],
      [appearance.density, Object.values(appearance.densities)],
    ] as const) {
      expect(
        within(select(name))
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(options)
    }
  })

  it('aplica tema e destaque na hora e os mantém depois de recarregar', async () => {
    openSettings()

    await choose(appearance.theme, 'dark')
    await choose(appearance.accent, 'purple')
    await choose(appearance.density, 'cards')

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.accent).toBe('purple')
    await reload()
    expect(preferences()).toEqual({
      ...DEFAULTS,
      theme: 'dark',
      accent: 'purple',
      density: 'cards',
    })
    expect(select(appearance.density)).toHaveValue('cards')
  })

  it('grava só as preferências: nada da conta vai para o storage', async () => {
    openSettings()
    await screen.findByText(ME.email)

    await choose(appearance.avatarColor, 'red')
    await choose(appearance.density, 'table')

    expect(Object.keys(localStorage)).toEqual([APPEARANCE_STORAGE_KEY])
    expect(sessionStorage).toHaveLength(0)
    expect(record()).toEqual({ ...DEFAULTS, avatarColor: 'red', density: 'table' })
  })
})

describe('avatar', () => {
  it('mostra as iniciais na tela e no menu, com a cor escolhida ou a do destaque', async () => {
    openSettings()

    // Barra lateral e tela de configurações.
    expect(avatars().map((avatar) => avatar.textContent)).toEqual(['AN', 'AN'])
    for (const avatar of avatars()) {
      expect(avatar).not.toHaveAttribute('data-avatar-color')
      // A mesma regra de cor de texto verificada para o destaque (`contrast.test.ts`).
      expect(avatar).toHaveClass('bg-primary', 'text-primary-foreground')
    }

    await choose(appearance.avatarColor, 'blue')
    for (const avatar of avatars()) {
      expect(avatar).toHaveAttribute('data-avatar-color', 'blue')
    }
    expect(document.documentElement.dataset.accent).toBe('green')

    await reload()
    expect(avatars()[0]).toHaveAttribute('data-avatar-color', 'blue')

    await choose(appearance.avatarColor, 'accent')
    for (const avatar of avatars()) {
      expect(avatar).not.toHaveAttribute('data-avatar-color')
    }
    expect(record().avatarColor).toBeNull()
  })

  it('fica acima do botão de sair com a barra recolhida e aparece na gaveta', async () => {
    openSettings()

    await userEvent.click(screen.getByRole('button', { name: nav.collapse }))
    const menu = screen.getByRole('button', { name: nav.logout }).parentElement!
    expect(menu).toHaveClass('flex-col')
    expect(menu.firstElementChild).toHaveAttribute('data-slot', 'avatar')

    await userEvent.click(screen.getByRole('button', { name: nav.openMenu }))
    expect(avatars(screen.getByRole('dialog'))).toHaveLength(1)
  })

  it('acompanha a conta atual, e as preferências continuam as do navegador', async () => {
    const { router } = openSettings()
    await choose(appearance.avatarColor, 'pink')

    act(() => useSessionStore.getState().setUser(BIA))
    await act(() => router.navigate('/settings'))

    expect(avatars().map((avatar) => avatar.textContent)).toEqual(['BI', 'BI'])
    expect(avatars()[0]).toHaveAttribute('data-avatar-color', 'pink')
    expect(select(appearance.avatarColor)).toHaveValue('pink')
  })

  it('sem nenhum caractere visível no login, mostra um ícone', () => {
    openSettings({ ...ME, login: '​' })

    expect(avatars()[0]!.querySelector('svg')).toBeInTheDocument()
  })

  it('antes de a identidade chegar, não há avatar', () => {
    signInForTest('jwt-da-ana')
    stubApi({ 'GET /auth/me': () => new Promise(() => {}) })

    renderRoutes(routes, '/settings')

    expect(screen.getByRole('heading', { name: settings.profile.title })).toBeInTheDocument()
    expect(avatars()).toHaveLength(0)
  })
})

describe('valor inválido e storage recusando', () => {
  it.each([
    ['theme', 'neon'],
    ['accent', 'brown'],
    ['avatarColor', 'brown'],
    ['avatarColor', 7],
    ['density', 'mosaic'],
    ['singleKeyShortcuts', 'nao'],
    ['singleKeyShortcuts', 0],
  ])('ignora %s = %j e aplica os demais campos', async (field, value) => {
    const valid = {
      theme: 'dark',
      accent: 'blue',
      avatarColor: 'red',
      density: 'cards',
      singleKeyShortcuts: false,
    }
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ state: { ...valid, [field]: value }, version: 0 }),
    )

    await useAppearanceStore.persist.rehydrate()

    expect(preferences()).toEqual({
      ...valid,
      [field]: DEFAULTS[field as keyof typeof DEFAULTS],
    })
  })

  it('um registro antigo, só com tema e cor, continua valendo', async () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ state: { theme: 'light', accent: 'lime' }, version: 0 }),
    )

    await useAppearanceStore.persist.rehydrate()

    expect(preferences()).toEqual({ ...DEFAULTS, theme: 'light', accent: 'lime' })
  })

  it('com a gravação recusada, a escolha vale na aba e nada lança', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cota', 'QuotaExceededError')
    })
    openSettings()

    expect(() => useAppearanceStore.getState().setDensity('blocks')).not.toThrow()
    await choose(appearance.theme, 'dark')

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(preferences()).toEqual({ ...DEFAULTS, theme: 'dark', density: 'blocks' })
  })

  it('com a leitura recusada ou o registro corrompido, fica com o que tem', async () => {
    useAppearanceStore.getState().setAccent('orange')
    localStorage.setItem(APPEARANCE_STORAGE_KEY, '{quebrado')
    await useAppearanceStore.persist.rehydrate()
    expect(preferences().accent).toBe('orange')

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError')
    })
    await useAppearanceStore.persist.rehydrate()
    expect(preferences().accent).toBe('orange')
  })
})

describe('duas abas', () => {
  it('aplica o que a outra gravou, sem eco, e não o desfaz na escolha seguinte', async () => {
    openSettings()
    await choose(appearance.theme, 'light')

    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const other = {
      theme: 'dark',
      accent: 'pink',
      avatarColor: 'blue',
      density: 'table',
      singleKeyShortcuts: false,
    }
    await otherTabWrites(other)

    expect(preferences()).toEqual(other)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(select(appearance.density)).toHaveValue('table')
    expect(writes).toHaveBeenCalledTimes(1) // só a gravação feita pela "outra aba"

    await choose(appearance.density, 'cards')
    expect(record()).toEqual({ ...other, density: 'cards' })
  })

  it('aplica a volta do avatar ao destaque', async () => {
    openSettings()
    await choose(appearance.avatarColor, 'blue')

    await otherTabWrites({ ...DEFAULTS, avatarColor: null })

    expect(preferences().avatarColor).toBeNull()
  })

  it('com o storage apagado em outra aba, mantém o que tem; outra chave não é lida', async () => {
    openSettings()
    await choose(appearance.accent, 'yellow')

    localStorage.clear()
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    expect(preferences().accent).toBe('yellow')

    const reads = vi.spyOn(Storage.prototype, 'getItem')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'outra-chave' }))
    })
    expect(reads).not.toHaveBeenCalled()
  })
})
