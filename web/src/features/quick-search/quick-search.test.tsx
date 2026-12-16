import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { useSessionStore } from '@/features/auth/session-store'
import { APPEARANCE_STORAGE_KEY } from '@/features/theme/appearance'
import { AppearanceController } from '@/features/theme/AppearanceController'
import { useAppearanceStore } from '@/features/theme/theme-store'
import type { EntryListItem } from '@/features/vault/vault-api'
import { ME, OTHER, renderVault } from '@/features/vault/vault-test-support'
import ptBR from '@/i18n/locales/pt-BR.json'
import { renderRoutes } from '@/test/render'
import { filterEntries } from './filter-entries'
import { useQuickSearch } from './use-quick-search'

const { search, shortcuts, vault, nav } = ptBR

const entry = (n: number, title: string, login: string | null): EntryListItem => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  title,
  login,
  updatedAt: '2026-10-02T11:30:00Z',
})

const AGENCY = entry(1, 'Agência Central', 'ana@banco.example')
const MAIL = entry(2, 'E-mail pessoal', 'Ana.Souza')
const NO_LOGIN = entry(3, 'Cofre físico', null)
const TWIN = entry(4, 'E-mail pessoal', 'Ana.Souza')
const ENTRIES = [AGENCY, MAIL, NO_LOGIN, TWIN]

const list = { 'GET /vault/entries': { body: ENTRIES } }

const open = (route = '/', handlers: Parameters<typeof renderVault>[0] = list) =>
  renderVault(handlers, route)

const dialog = () => screen.queryByRole('dialog', { name: search.title })
const input = () => screen.getByRole('combobox', { name: search.label })
const options = () => screen.queryAllByRole('option').map((option) => option.textContent)
const searchButtons = () => screen.getAllByRole('button', { name: search.button })
const pressCtrlK = (target: Element = document.body) =>
  fireEvent.keyDown(target, { key: 'k', ctrlKey: true })
const text = (item: EntryListItem) => item.title + (item.login ?? vault.list.noLogin)

async function openWithSlash() {
  await userEvent.keyboard('/')
  return screen.findByRole('dialog', { name: search.title })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('abrir e fechar', () => {
  it('abre por Ctrl+K, por `/` e pelos botões; `Esc` fecha e devolve o foco', async () => {
    open()
    const collapse = screen.getByRole('button', { name: nav.collapse })

    for (const trigger of [() => pressCtrlK(), () => userEvent.keyboard('/')]) {
      collapse.focus()
      await trigger()
      expect(await screen.findByRole('dialog', { name: search.title })).toBeInTheDocument()
      expect(input()).toHaveFocus()
      expect(input()).toHaveValue('') // a tecla do atalho não é digitada na busca

      await userEvent.keyboard('{Escape}')
      expect(dialog()).not.toBeInTheDocument()
      expect(collapse).toHaveFocus()
    }

    // Barra lateral e barra superior (uma das duas fica oculta por CSS).
    expect(searchButtons()).toHaveLength(2)
    for (const button of searchButtons()) {
      await userEvent.click(button)
      expect(dialog()).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: search.close }))
      expect(dialog()).not.toBeInTheDocument()
      expect(button).toHaveFocus()
    }
  })

  it('o botão da barra lateral recolhida continua disponível', async () => {
    open()

    await userEvent.click(screen.getByRole('button', { name: nav.collapse }))
    await userEvent.click(searchButtons()[1]!)

    expect(dialog()).toBeInTheDocument()
  })

  it('não existe nas telas de entrada', async () => {
    renderRoutes(routes, '/login')

    pressCtrlK()
    await userEvent.keyboard('/')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: search.button })).not.toBeInTheDocument()
  })

  it('contém a ação padrão do navegador ao abrir e com a busca aberta', async () => {
    open()

    expect(pressCtrlK()).toBe(false) // `false`: o padrão foi impedido
    await screen.findByRole('option', { name: new RegExp(AGENCY.title) })
    await userEvent.keyboard('{ArrowDown}')
    const selected = () => screen.getByRole('option', { selected: true }).textContent

    expect(pressCtrlK(input())).toBe(false)
    expect(selected()).toBe(text(MAIL)) // Ctrl+K não move a seleção
    expect(dialog()).toBeInTheDocument()
  })

  it('no macOS é Cmd+K, e o botão diz ⌘K', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    open()
    expect(searchButtons()[1]).toHaveTextContent('⌘K')

    pressCtrlK()
    expect(dialog()).not.toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true })
    expect(await screen.findByRole('dialog', { name: search.title })).toBeInTheDocument()
  })
})

describe('resultados', () => {
  it('filtra por trecho do título ou do login, sem acentos nem maiúsculas, na ordem da lista', async () => {
    open()
    await openWithSlash()
    await screen.findAllByRole('option')
    expect(options()).toEqual(ENTRIES.map(text))

    for (const [term, expected] of [
      ['AGENCIA', [AGENCY]],
      ['banco.ex', [AGENCY]],
      ['souza', [MAIL, TWIN]],
      ['fisico', [NO_LOGIN]],
    ] as const) {
      await userEvent.clear(input())
      await userEvent.type(input(), term)
      expect(options()).toEqual(expected.map(text))
    }
  })

  it('Enter leva ao detalhe do item selecionado, mesmo entre entradas iguais', async () => {
    const { router } = open()
    await openWithSlash()
    await userEvent.type(input(), 'souza')
    await screen.findAllByRole('option')

    await userEvent.keyboard('{ArrowDown}{Enter}')

    expect(router.state.location.pathname).toBe(`/vault/${TWIN.id}`)
    expect(dialog()).not.toBeInTheDocument()
  })

  it('o clique leva ao detalhe, e a busca reabre em branco', async () => {
    const { router } = open()
    await openWithSlash()
    await userEvent.type(input(), 'agencia')
    await userEvent.click(await screen.findByRole('option'))

    expect(router.state.location.pathname).toBe(`/vault/${AGENCY.id}`)
    expect(dialog()).not.toBeInTheDocument()

    await userEvent.click(searchButtons()[0]!)
    expect(input()).toHaveValue('')
  })

  it('carregando, erro com nova tentativa pelo teclado e, depois, a lista', async () => {
    let attempts = 0
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    open('/', {
      'GET /vault/entries': async () => {
        attempts += 1
        if (attempts === 1) {
          await gate
          return { status: 500 }
        }
        return { body: ENTRIES }
      },
    })
    await openWithSlash()

    expect(screen.getByRole('status', { name: vault.loading })).toBeInTheDocument()
    expect(screen.queryByText(search.noResults)).not.toBeInTheDocument()

    await act(async () => release())
    const retry = await screen.findByRole('button', { name: vault.loadError.retry })
    retry.focus()
    await userEvent.keyboard('{Enter}')

    expect(await screen.findAllByRole('option')).toHaveLength(ENTRIES.length)
  })

  it('distingue cofre vazio de nenhum resultado', async () => {
    open('/', { 'GET /vault/entries': { body: [] } })
    await openWithSlash()

    expect(await screen.findByText(search.empty)).toBeInTheDocument()
    expect(screen.queryByText(search.noResults)).not.toBeInTheDocument()
  })

  it('avisa quando o texto não encontra nada', async () => {
    open()
    await openWithSlash()
    await userEvent.type(input(), 'zzz')

    expect(await screen.findByText(search.noResults)).toBeInTheDocument()
    expect(screen.queryByText(search.empty)).not.toBeInTheDocument()
    expect(options()).toEqual([])
  })

  it('título hostil aparece como texto', async () => {
    const hostile = entry(5, '<img src=x onerror=alert(1)>', '<b>x</b>')
    open('/', { 'GET /vault/entries': { body: [hostile] } })
    await openWithSlash()

    const option = await screen.findByRole('option')
    expect(option).toHaveTextContent(hostile.title)
    expect(option.querySelector('img, b')).toBeNull()
  })
})

describe('o que a busca usa e guarda', () => {
  it('só a lista do próprio cofre, pedida apenas quando abre', async () => {
    const { calls } = open()
    const vaultCalls = () =>
      calls.filter((call) => call.path.startsWith('/vault')).map((call) => call.path)
    await screen.findByText(ME.login)
    expect(vaultCalls()).toEqual([])

    await openWithSlash()
    await screen.findAllByRole('option')
    await userEvent.type(input(), 'agencia')

    expect(vaultCalls()).toEqual(['/vault/entries'])
  })

  it('o texto digitado não vai para storage, endereço nem título da aba', async () => {
    const { router } = open()
    await screen.findByText(ME.login)
    const before = { url: router.state.location, title: document.title }

    await openWithSlash()
    await userEvent.type(input(), 'agencia')
    const stored = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])

    expect(stored()).not.toContain('agencia')
    expect(router.state.location).toBe(before.url)
    expect(document.title).toBe(before.title)
  })

  it('fechar descarta o que foi digitado', async () => {
    open()
    await openWithSlash()
    await userEvent.type(input(), 'agencia')

    await userEvent.keyboard('{Escape}')
    await openWithSlash()

    expect(input()).toHaveValue('')
  })
})

describe('conta e sessão', () => {
  it('a troca de conta fecha a busca; reaberta, só mostra a conta nova', async () => {
    let entries = ENTRIES
    open('/', { 'GET /vault/entries': () => ({ body: entries }) })
    await openWithSlash()
    await screen.findAllByRole('option')
    await userEvent.type(input(), 'agencia')

    entries = [entry(6, 'Conta da Bia', 'bia')]
    act(() => useSessionStore.getState().setUser(OTHER))

    expect(dialog()).not.toBeInTheDocument()
    await openWithSlash()
    expect(await screen.findByRole('option')).toHaveTextContent('Conta da Bia')
    expect(input()).toHaveValue('')
    expect(screen.queryByText(AGENCY.title)).not.toBeInTheDocument()
  })

  it('a sessão que expira leva ao login, e a busca não volta depois de entrar', async () => {
    open()
    await openWithSlash()

    act(() => useSessionStore.getState().expire())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(AGENCY.title)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: search.button })).not.toBeInTheDocument()
  })

  it('a busca vale para a conta em que foi aberta, antes mesmo de qualquer navegação', () => {
    act(() => useSessionStore.getState().setUser(ME))
    const { result } = renderHook(() => useQuickSearch(), {
      wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    act(() => result.current.show())
    expect(result.current.open).toBe(true)

    act(() => useSessionStore.getState().setUser(OTHER))

    expect(result.current.open).toBe(false)
  })

  it('voltar e avançar no navegador fecham a busca de vez', async () => {
    const { router } = open()
    await act(() => router.navigate('/settings'))
    pressCtrlK()
    expect(dialog()).toBeInTheDocument()

    await act(() => router.navigate(-1))
    expect(dialog()).not.toBeInTheDocument()
    await act(() => router.navigate(1))
    expect(dialog()).not.toBeInTheDocument()
  })
})

describe('atalhos na aplicação', () => {
  it('`n` abre a criação de entrada, e lá `/` e `n` são texto; Ctrl+K continua', async () => {
    const { router } = open('/vault')
    await screen.findByText(AGENCY.title)

    await userEvent.keyboard('n')
    expect(router.state.location.pathname).toBe('/vault/new')

    const title = screen.getByRole('textbox', { name: vault.form.fields.title })
    await userEvent.type(title, 'n/')
    expect(title).toHaveValue('n/')

    // Fora de um campo, a tela de formulário continua sem os atalhos de uma tecla.
    ;(document.activeElement as HTMLElement).blur()
    await userEvent.keyboard('/n')
    expect(dialog()).not.toBeInTheDocument()

    pressCtrlK(title)
    expect(await screen.findByRole('dialog', { name: search.title })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(title).toHaveValue('n/')
  })

  it('com a gaveta aberta, nenhum atalho age', async () => {
    const { router } = open()
    await userEvent.click(screen.getByRole('button', { name: nav.openMenu }))
    const drawer = await screen.findByRole('dialog')

    await userEvent.keyboard('n/')
    pressCtrlK(within(drawer).getAllByRole('link')[0])

    expect(router.state.location.pathname).toBe('/')
    expect(dialog()).not.toBeInTheDocument()
  })

  it('com a busca aberta, `n` é texto da busca', async () => {
    const { router } = open()
    await openWithSlash()

    await userEvent.keyboard('n')

    expect(input()).toHaveValue('n')
    expect(router.state.location.pathname).toBe('/')
  })
})

describe('cartão de atalhos em Configurações', () => {
  const checkbox = () => screen.getByRole('checkbox', { name: shortcuts.singleKeys })

  it('lista os atalhos e desliga `/` e `n`, mantendo Ctrl+K, também depois de recarregar', async () => {
    const { router } = open('/settings')
    const card = screen.getByRole('heading', { name: shortcuts.title }).closest('section')!
    expect(
      within(card)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Ctrl+K', '/', 'n'])
    expect(checkbox()).toBeChecked()

    await userEvent.click(checkbox())
    await userEvent.keyboard('/n')
    expect(dialog()).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings')
    pressCtrlK()
    expect(dialog()).toBeInTheDocument()

    const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY)!
    expect(JSON.parse(saved).state.singleKeyShortcuts).toBe(false)
    await act(async () => {
      useAppearanceStore.setState(useAppearanceStore.getInitialState(), true)
      localStorage.setItem(APPEARANCE_STORAGE_KEY, saved)
      await useAppearanceStore.persist.rehydrate()
    })
    expect(useAppearanceStore.getState().singleKeyShortcuts).toBe(false)
  })

  it('o que outra aba grava vale aqui', async () => {
    open('/settings')
    render(<AppearanceController />)

    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ state: { singleKeyShortcuts: false }, version: 0 }),
    )
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }))
    })

    expect(checkbox()).not.toBeChecked()
    await userEvent.keyboard('/')
    expect(dialog()).not.toBeInTheDocument()
  })
})

describe('filterEntries', () => {
  it('um texto só de espaços não filtra, e o id e o "Sem login" não contam', () => {
    expect(filterEntries(ENTRIES, '   ')).toEqual(ENTRIES)
    expect(filterEntries(ENTRIES, '  agencia  ')).toEqual([AGENCY])
    expect(filterEntries(ENTRIES, '0000')).toEqual([])
    expect(filterEntries(ENTRIES, vault.list.noLogin)).toEqual([])
  })
})
