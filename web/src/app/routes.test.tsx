import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteObject } from 'react-router'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { routes } from './routes'
import type { RouteHandle } from './route-title'

vi.mock('@/features/health/HealthPage', () => ({
  HealthPage: () => {
    throw new Error('segredo-da-excecao: db.keytography.local')
  },
}))

const ME = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Member' }

function leaves(tree: RouteObject[]): RouteObject[] {
  return tree.flatMap((route) => (route.children ? leaves(route.children) : [route]))
}

beforeEach(() => {
  stubApi({ 'GET /auth/me': { body: ME } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.title = ''
})

describe('endereço inexistente', () => {
  it.each(['/nao-existe', '/vault/abc/outra/coisa', '/supervision/a/b/c/d'])(
    'sem sessão, %s mostra a tela própria e não leva ao login',
    async (path) => {
      const { router } = renderRoutes(routes, path)

      expect(
        await screen.findByRole('heading', { name: ptBR.errors.notFound.title }),
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: ptBR.errors.home })).toHaveAttribute('href', '/')
      expect(router.state.location.pathname).toBe(path)
    },
  )

  it('com sessão, mostra a mesma tela, sem a barra lateral da aplicação', async () => {
    signInForTest()
    renderRoutes(routes, '/nao-existe')

    expect(
      await screen.findByRole('heading', { name: ptBR.errors.notFound.title }),
    ).toBeInTheDocument()
    expect(screen.getByText(ptBR.errors.notFound.description)).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: ptBR.nav.label })).not.toBeInTheDocument()
    expect(document.title).toBe(`${ptBR.titles.notFound} · ${ptBR.app.name}`)
  })
})

describe('erro ao desenhar uma tela', () => {
  it('mostra a tela genérica, sem o detalhe do erro, com um link comum para o início', async () => {
    signInForTest()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderRoutes(routes, '/')

    expect(
      await screen.findByRole('heading', { name: ptBR.errors.unexpected.title }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/segredo-da-excecao/)).not.toBeInTheDocument()
    expect(screen.queryByText(/db\.keytography\.local/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: ptBR.errors.home })).toHaveAttribute('href', '/')
    expect(document.title).toBe(`${ptBR.titles.error} · ${ptBR.app.name}`)
    vi.restoreAllMocks()
  })
})

describe('título da aba', () => {
  it('toda tela da tabela de rotas declara um título', () => {
    const missing = leaves(routes)
      .filter((route) => !(route.handle as Partial<RouteHandle> | undefined)?.title)
      .map((route) => route.path ?? '(índice)')
    expect(missing).toEqual([])
  })

  it('todo título declarado existe em pt-BR e é fixo', () => {
    for (const route of leaves(routes)) {
      const key = (route.handle as RouteHandle).title
      expect(ptBR.titles[key]).toEqual(expect.any(String))
      expect(ptBR.titles[key]).not.toMatch(/[{}:]/)
    }
  })

  it('telas de entrada: título da tela, sem o identificador', async () => {
    renderRoutes(routes, '/login')

    await waitFor(() => expect(document.title).toBe(`${ptBR.titles.login} · ${ptBR.app.name}`))
  })

  it('detalhe de uma entrada: título genérico, nunca o identificador da URL', async () => {
    signInForTest()
    renderRoutes(routes, '/vault/identificador-secreto-123')

    await waitFor(() => expect(document.title).toBe(`${ptBR.titles.entry} · ${ptBR.app.name}`))
    expect(document.title).not.toContain('identificador-secreto-123')
  })

  it('supervisão: título genérico, sem o identificador da conta nem da entrada', async () => {
    signInForTest('jwt', 60_000, { ...ME, role: 'Admin' })
    stubApi({ 'GET /auth/me': { body: { ...ME, role: 'Admin' } } })
    renderRoutes(routes, '/supervision/conta-xyz/entries/entrada-xyz')

    await waitFor(() =>
      expect(document.title).toBe(`${ptBR.titles.supervisedEntry} · ${ptBR.app.name}`),
    )
  })
})
