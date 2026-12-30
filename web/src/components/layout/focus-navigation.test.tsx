import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef } from 'react'
import { Link, type RouteObject } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundPage } from '@/features/errors/ErrorScreen'
import { ME, renderVault } from '@/features/vault/vault-test-support'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { AppShell } from './AppShell'

const { nav, search } = ptBR

function Home() {
  return (
    <>
      <h1>início</h1>
      <Link to="/b">ir para b</Link>
      <button>botão da tela inicial</button>
    </>
  )
}

function ScreenB() {
  return (
    <>
      <h1>tela b</h1>
      <button>botão da tela b</button>
    </>
  )
}

/** Uma tela que, como as de formulário, leva o foco a um elemento dela ao abrir. */
function OwnFocus() {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus(), [])
  return <input ref={field} aria-label="campo focado pela tela" />
}

function Entry() {
  return <h1>entrada</h1>
}

const tree: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <Home /> },
      { path: 'b', element: <ScreenB /> },
      { path: 'own', element: <OwnFocus /> },
      { path: 'entries/:id', element: <Entry /> },
      { path: 'vault', element: <ScreenB /> },
      { path: 'settings', element: <ScreenB /> },
    ],
  },
  { path: '/login', element: <Link to="/">entrar</Link> },
  { path: '*', element: <NotFoundPage /> },
]

const main = () => screen.getByRole('main')
const sidebarLink = (name: string) =>
  within(screen.getByRole('navigation', { name: nav.label })).getByRole('link', { name })

function renderApp(route = '/') {
  return renderRoutes(tree, route)
}

beforeEach(() => {
  signInForTest()
  stubApi({ 'GET /auth/me': { body: ME } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('link "Pular para o conteúdo"', () => {
  it('é o primeiro item alcançável, vem do arquivo de tradução e fica visível ao receber o foco', async () => {
    renderApp()

    await userEvent.tab()

    const link = screen.getByRole('link', { name: ptBR.nav.skipToContent })
    expect(link).toHaveFocus()
    expect(ptBR.nav.skipToContent).toBe('Pular para o conteúdo')
    // Escondido só até receber o foco (`sr-only` sai com `focus:not-sr-only`).
    expect(link).toHaveClass('sr-only', 'focus:not-sr-only')
  })

  it('Enter leva o foco ao conteúdo principal, sem mudar o endereço nem o histórico', async () => {
    const { router } = renderApp('/b')
    const before = router.state.historyAction

    await userEvent.tab()
    await userEvent.keyboard('{Enter}')

    expect(main()).toHaveFocus()
    expect(router.state.location.pathname).toBe('/b')
    expect(router.state.location.hash).toBe('')
    expect(window.location.hash).toBe('')
    expect(router.state.historyAction).toBe(before)
  })

  it('o primeiro Tab depois do link vai ao primeiro controle do conteúdo, não à barra lateral', async () => {
    renderApp('/b')

    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await userEvent.tab()

    expect(screen.getByRole('button', { name: 'botão da tela b' })).toHaveFocus()
  })

  it('tecla segurada ou clique duplo: um acionamento, um efeito', async () => {
    const { router } = renderApp('/b')
    const link = screen.getByRole('link', { name: ptBR.nav.skipToContent })

    await userEvent.dblClick(link)
    link.focus()
    await userEvent.keyboard('{Enter}{Enter}{Enter}')

    expect(main()).toHaveFocus()
    expect(router.state.location.pathname).toBe('/b')
    expect(router.state.location.hash).toBe('')
    expect(router.state.historyAction).toBe('POP')
  })
})

describe('foco ao trocar de tela', () => {
  it('navegar por um link da barra lateral leva o foco ao conteúdo e o Tab seguinte vai ao conteúdo', async () => {
    renderApp()

    await userEvent.click(sidebarLink(nav.vault))

    expect(await screen.findByRole('heading', { name: 'tela b' })).toBeInTheDocument()
    expect(main()).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'botão da tela b' })).toHaveFocus()
  })

  it('navegar por um link do próprio conteúdo (que sai da tela) não deixa o foco no corpo', async () => {
    renderApp()

    await userEvent.click(screen.getByRole('link', { name: 'ir para b' }))

    expect(await screen.findByRole('heading', { name: 'tela b' })).toBeInTheDocument()
    expect(main()).toHaveFocus()
    expect(document.body).not.toHaveFocus()
  })

  it('o foco já está no conteúdo quando a navegação termina, sem espera', async () => {
    const { router } = renderApp()

    await act(() => router.navigate('/b'))

    expect(main()).toHaveFocus()
  })

  it('entrar na área autenticada por uma navegação (login) leva o foco ao conteúdo', async () => {
    renderApp('/login')

    await userEvent.click(screen.getByRole('link', { name: 'entrar' }))

    expect(await screen.findByRole('heading', { name: 'início' })).toBeInTheDocument()
    expect(main()).toHaveFocus()
  })

  it('o foco não rola a página', async () => {
    renderApp()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    await userEvent.click(sidebarLink(nav.vault))
    await screen.findByRole('heading', { name: 'tela b' })

    const onMain = focus.mock.instances.map((element, index) => [element, focus.mock.calls[index]])
    expect(onMain).toContainEqual([main(), [{ preventScroll: true }]])
  })

  it('não age na primeira carga', () => {
    renderApp('/b')

    expect(main()).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })

  it('não age em voltar nem em avançar do navegador', async () => {
    const { router } = renderApp()
    await userEvent.click(sidebarLink(nav.vault))
    await screen.findByRole('heading', { name: 'tela b' })

    const settings = sidebarLink(nav.settings)
    settings.focus()
    await act(() => router.navigate(-1))
    expect(await screen.findByRole('heading', { name: 'início' })).toBeInTheDocument()
    expect(settings).toHaveFocus()

    await act(() => router.navigate(1))
    expect(await screen.findByRole('heading', { name: 'tela b' })).toBeInTheDocument()
    expect(settings).toHaveFocus()
  })

  it('uma tela que foca o próprio campo ao abrir fica com o foco nele', async () => {
    const { router } = renderApp()

    await act(() => router.navigate('/own'))

    expect(await screen.findByLabelText('campo focado pela tela')).toHaveFocus()
    expect(main()).not.toHaveFocus()
  })

  it('várias navegações seguidas terminam com o foco no conteúdo da última', async () => {
    const { router } = renderApp()

    await act(async () => {
      void router.navigate('/b')
      void router.navigate('/entries/1')
      void router.navigate('/entries/2')
      await router.navigate('/settings')
    })

    expect(await screen.findByRole('heading', { name: 'tela b' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings')
    expect(main()).toHaveFocus()
  })

  it('mesmo caminho com outra query string ou hash não conta como outra tela', async () => {
    const { router } = renderApp('/b')
    const settings = sidebarLink(nav.settings)
    settings.focus()

    await act(() => router.navigate('/b?pagina=2'))
    await act(() => router.navigate('/b?pagina=2#fim'))

    expect(settings).toHaveFocus()
  })

  it('mesma tela com outro parâmetro de rota conta como navegação', async () => {
    const { router } = renderApp('/entries/1')
    const settings = sidebarLink(nav.settings)
    settings.focus()

    await act(() => router.navigate('/entries/2'))

    expect(main()).toHaveFocus()
  })

  it('uma tela que sai da casca (endereço inexistente) leva o foco ao conteúdo da tela de erro', async () => {
    const { router } = renderApp('/')

    await act(() => router.navigate('/nao-existe'))

    const notFound = await screen.findAllByRole('heading', { name: ptBR.errors.notFound.title })
    expect(notFound.length).toBeGreaterThan(0)
    const mains = screen.getAllByRole('main')
    expect(mains.some((element) => element === document.activeElement)).toBe(true)
  })
})

describe('foco depois de fechar a gaveta de navegação', () => {
  it('navegar por um link da gaveta leva o foco ao conteúdo da tela nova, não ao botão do menu', async () => {
    renderApp()
    const menu = screen.getByRole('button', { name: nav.openMenu })

    await userEvent.click(menu)
    const drawer = await screen.findByRole('dialog')
    await userEvent.click(within(drawer).getByRole('link', { name: nav.vault }))

    expect(await screen.findByRole('heading', { name: 'tela b' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(main()).toHaveFocus()
    expect(menu).not.toHaveFocus()
  })

  it('fechar a gaveta sem trocar de tela devolve o foco ao botão do menu, nunca ao corpo', async () => {
    renderApp()
    const menu = screen.getByRole('button', { name: nav.openMenu })

    await userEvent.click(menu)
    const drawer = await screen.findByRole('dialog')
    // O link da tela em que a pessoa já está: o endereço não muda.
    await userEvent.click(within(drawer).getByRole('link', { name: nav.home }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(menu).toHaveFocus()
  })
})

describe('foco depois de escolher uma entrada na busca rápida', () => {
  const ENTRY_ID = '00000000-0000-4000-8000-000000000001'
  const list = {
    'GET /vault/entries': {
      body: [
        { id: ENTRY_ID, title: 'Agência Central', login: 'ana', updatedAt: '2026-10-02T11:30:00Z' },
      ],
    },
  }

  it('leva o foco ao conteúdo da tela da entrada, não ao botão que abriu a busca', async () => {
    renderVault(list, '/vault')
    const [button] = screen.getAllByRole('button', { name: search.button })
    await userEvent.click(button!)

    await userEvent.click(await screen.findByRole('option', { name: /Agência Central/ }))

    await waitFor(() => expect(screen.queryByRole('dialog', { name: search.title })).toBeNull())
    expect(main()).toHaveFocus()
    expect(button).not.toHaveFocus()
  })

  it('Esc, sem escolher nada, ainda devolve o foco a quem o tinha', async () => {
    renderVault(list, '/vault')
    const [button] = screen.getAllByRole('button', { name: search.button })
    await userEvent.click(button!)
    await screen.findByRole('dialog', { name: search.title })

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

    await waitFor(() => expect(button).toHaveFocus())
  })
})
