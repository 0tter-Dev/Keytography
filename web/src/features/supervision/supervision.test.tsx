import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { confirmAccount } from '@/features/auth/session'
import { useSessionStore } from '@/features/auth/session-store'
import { ENTRY, ID, ID2, PASSWORD, listItem } from '@/features/vault/vault-test-support'
import ptBR from '@/i18n/locales/pt-BR.json'
import { resetSecretClipboard } from '@/lib/secret-clipboard'
import { signInForTest, stubApi, type StubReply } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'

const { supervision, nav, vault, settings } = ptBR
const { recalculate, notice, lookup } = supervision

const ADMIN = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Admin' }
const MEMBER = { ...ADMIN, role: 'Member' }
const OTHER_ADMIN = { id: 'u9', login: 'rui', email: 'rui@example.com', role: 'Admin' }
const TARGET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const LIST = `GET /vault/users/${TARGET}/entries`
const DETAIL = `GET /vault/users/${TARGET}/entries/${ID}`
const RECALCULATE = 'POST /vault/password-evaluation/recalculate'
const SECOND = { ...ENTRY, id: ID2, title: 'Rede', password: 'outra-senha-99' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetSecretClipboard()
})

type Handlers = Parameters<typeof stubApi>[0]
type Me = typeof ADMIN

function open(route: string, handlers: Handlers = {}, me: Me = ADMIN) {
  signInForTest('jwt-da-ana', undefined, me)
  const api = stubApi({
    'GET /auth/me': { body: me },
    'GET /health': { body: { status: 'healthy', checks: [] } },
    [LIST]: { body: [listItem(ENTRY), listItem(SECOND)] },
    [DETAIL]: { body: ENTRY },
    [`GET /vault/users/${TARGET}/entries/${ID2}`]: { body: SECOND },
    ...handlers,
  })
  return { ...api, ...renderRoutes(routes, route) }
}

const supervisionCalls = (calls: { method: string; path: string }[]) =>
  calls.filter((call) => /\/vault\/(users|password-evaluation)/.test(call.path))
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))
const heading = (name: string) => screen.findByRole('heading', { name })
const navLink = () => screen.queryByRole('link', { name: nav.supervision })
const passwordInput = () => screen.getByLabelText(vault.form.fields.password)

describe('acesso por perfil', () => {
  it.each(['/supervision', `/supervision/${TARGET}`, `/supervision/${TARGET}/entries/${ID}`])(
    'um Member que abre %s volta ao início sem nenhuma chamada de supervisão',
    async (route) => {
      const { router, calls } = open(route, {}, MEMBER)

      await waitFor(() => expect(router.state.location.pathname).toBe('/'))
      await settle()

      expect(navLink()).not.toBeInTheDocument()
      expect(supervisionCalls(calls)).toHaveLength(0)
    },
  )

  it('um Admin vê o item de navegação e a área', async () => {
    open('/supervision')

    expect(await heading(supervision.title)).toBeInTheDocument()
    expect(navLink()).toHaveAttribute('href', '/supervision')
  })

  it('enquanto o perfil não é conhecido, não redireciona, não mostra o item e não chama a API', async () => {
    signInForTest('jwt-da-ana')
    const { calls } = stubApi({ 'GET /auth/me': () => new Promise<StubReply>(() => {}) })
    const { router } = renderRoutes(routes, `/supervision/${TARGET}`)

    expect(await screen.findByText(supervision.checkingProfile)).toBeInTheDocument()
    await settle()

    expect(router.state.location.pathname).toBe(`/supervision/${TARGET}`)
    expect(navLink()).not.toBeInTheDocument()
    expect(supervisionCalls(calls)).toHaveLength(0)
  })

  it.each([
    ['perde o perfil de Admin', MEMBER],
    ['troca de conta', OTHER_ADMIN],
  ])('com o detalhe aberto, quando a pessoa %s a área e os dados saem', async (_, next) => {
    let me: Me = ADMIN
    const { router, client } = open(`/supervision/${TARGET}/entries/${ID}`, {
      'GET /auth/me': () => ({ body: me }),
    })
    await heading(ENTRY.title)

    me = next
    await act(() => confirmAccount())

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.queryByDisplayValue(PASSWORD)).not.toBeInTheDocument()
    await waitFor(() =>
      expect(client.getQueryCache().findAll({ queryKey: ['supervision'] })).toHaveLength(0),
    )
  })
})

describe('consulta somente leitura', () => {
  it('leva do ID à lista e ao detalhe usando só GET', async () => {
    const { router, calls } = open('/supervision')

    await userEvent.type(await screen.findByLabelText(lookup.label), TARGET.toUpperCase())
    await userEvent.click(screen.getByRole('button', { name: lookup.submit }))
    await userEvent.click(await screen.findByRole('link', { name: /Banco/ }))
    await heading(ENTRY.title)

    expect(router.state.location.pathname).toBe(`/supervision/${TARGET}/entries/${ID}`)
    expect(supervisionCalls(calls).map((call) => call.method)).toEqual(['GET', 'GET'])
  })

  it('o detalhe não oferece nenhum controle além de revelar, copiar e voltar', async () => {
    open(`/supervision/${TARGET}/entries/${ID}`)
    const card = (await heading(ENTRY.title)).parentElement!.parentElement!

    const names = (role: 'button' | 'link') =>
      within(card)
        .queryAllByRole(role)
        .map((element) => element.getAttribute('aria-label') ?? element.textContent)

    expect(names('button')).toEqual([
      'Copiar login',
      expect.stringContaining('senha'),
      'Copiar senha',
    ])
    expect(names('link')).toEqual([supervision.vault.backToList])
  })

  it('a senha vem oculta, e outra entrada volta a vir oculta', async () => {
    const { router } = open(`/supervision/${TARGET}/entries/${ID}`)
    await heading(ENTRY.title)
    expect(passwordInput()).toHaveAttribute('type', 'password')

    await userEvent.click(screen.getByRole('button', { name: /mostrar.*senha/i }))
    expect(passwordInput()).toHaveAttribute('type', 'text')

    await act(() => router.navigate(`/supervision/${TARGET}/entries/${ID2}`))
    await heading(SECOND.title)
    expect(passwordInput()).toHaveAttribute('type', 'password')
  })

  it('sair da tela apaga a lista e o detalhe do cache', async () => {
    const { router, client } = open(`/supervision/${TARGET}`)
    await userEvent.click(await screen.findByRole('link', { name: /Banco/ }))
    await heading(ENTRY.title)

    await act(() => router.navigate('/supervision'))

    await waitFor(() =>
      expect(client.getQueryCache().findAll({ queryKey: ['supervision'] })).toHaveLength(0),
    )
  })
})

describe('mensagens', () => {
  it('um ID mal formado é barrado no formulário', async () => {
    const { router, calls } = open('/supervision')

    await userEvent.type(await screen.findByLabelText(lookup.label), '../auth/me')
    await userEvent.click(screen.getByRole('button', { name: lookup.submit }))

    expect(await screen.findByText(lookup.invalid)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/supervision')
    expect(supervisionCalls(calls)).toHaveLength(0)
  })

  it.each([
    ['/supervision/abc', notice.invalidId.title],
    [`/supervision/abc/entries/${ID}`, notice.invalidId.title],
    [`/supervision/${TARGET}/entries/abc`, notice.entryNotFound.title],
  ])('o endereço %s não vira chamada', async (route, title) => {
    const { calls } = open(route)

    expect(await heading(title)).toBeInTheDocument()
    expect(supervisionCalls(calls)).toHaveLength(0)
  })

  it.each([
    [`/supervision/${TARGET}`, LIST, 404, notice.userNotFound.title],
    [`/supervision/${TARGET}`, LIST, 403, notice.forbidden.title],
    [`/supervision/${TARGET}`, LIST, 500, vault.loadError.title],
    [`/supervision/${TARGET}/entries/${ID}`, DETAIL, 404, notice.entryNotFound.title],
    [`/supervision/${TARGET}/entries/${ID}`, DETAIL, 403, notice.forbidden.title],
    [`/supervision/${TARGET}/entries/${ID}`, DETAIL, 500, vault.loadError.title],
  ])('%s com %s respondendo %i mostra a mensagem própria', async (route, key, status, title) => {
    open(route, { [key]: { status } })

    expect(await screen.findByText(title)).toBeInTheDocument()
  })

  it('um cofre vazio é diferente de um usuário inexistente', async () => {
    open(`/supervision/${TARGET}`, { [LIST]: { body: [] } })

    expect(await screen.findByText(supervision.vault.empty)).toBeInTheDocument()
    expect(screen.queryByText(notice.userNotFound.title)).not.toBeInTheDocument()
  })

  it.each([
    [`/supervision/${TARGET}`, LIST],
    [`/supervision/${TARGET}/entries/${ID}`, DETAIL],
  ])('um 403 depois de carregar %s tira o dado da tela', async (route, key) => {
    let status = 200
    const body = key === LIST ? [listItem(ENTRY)] : ENTRY
    const { client } = open(route, { [key]: () => ({ status, body }) })
    await screen.findByText(ENTRY.title)

    status = 403
    await act(() => client.refetchQueries({ queryKey: ['supervision'] }))

    expect(await heading(notice.forbidden.title)).toBeInTheDocument()
    expect(screen.queryByText(ENTRY.title)).not.toBeInTheDocument()
  })
})

describe('recálculo retroativo', () => {
  const action = () => screen.findByRole('button', { name: recalculate.action })
  const confirmButton = () => screen.getByRole('button', { name: recalculate.confirm.confirm })
  const posts = (calls: { method: string }[]) => calls.filter((call) => call.method === 'POST')

  async function start() {
    await userEvent.click(await action())
    await userEvent.click(confirmButton())
  }

  it('só envia depois da confirmação', async () => {
    const { calls } = open('/supervision', { [RECALCULATE]: { body: { updatedEntries: 3 } } })

    await userEvent.click(await action())
    expect(posts(calls)).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: recalculate.confirm.cancel }))
    await settle()

    expect(posts(calls)).toHaveLength(0)
  })

  it.each([
    [1, '1 entrada reavaliada.'],
    [3, '3 entradas reavaliadas.'],
  ])('mostra quantas entradas foram reavaliadas (%i)', async (updatedEntries, message) => {
    open('/supervision', { [RECALCULATE]: { body: { updatedEntries } } })

    await start()

    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('dois disparos da confirmação fazem um só envio', async () => {
    const { calls } = open('/supervision', { [RECALCULATE]: { body: { updatedEntries: 3 } } })
    await userEvent.click(await action())
    const button = confirmButton()

    await act(async () => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    await settle()

    expect(posts(calls)).toHaveLength(1)
  })

  it('em voo, o botão fica desabilitado mesmo depois de sair e voltar', async () => {
    const { router, calls } = open('/supervision', {
      [RECALCULATE]: () => new Promise<StubReply>(() => {}),
    })
    await start()

    await act(() => router.navigate('/settings'))
    await act(() => router.navigate('/supervision'))

    expect(await screen.findByRole('button', { name: recalculate.running })).toBeDisabled()
    expect(posts(calls)).toHaveLength(1)
  })

  it.each([
    ['um erro do servidor', () => ({ status: 500 })],
    ['a rede caída', () => Promise.reject(new TypeError('offline'))],
    ['uma resposta sem o número', () => ({ body: {} })],
  ])('com %s não afirma nada e não reenvia', async (_, reply) => {
    const { calls } = open('/supervision', { [RECALCULATE]: reply })

    await start()

    expect(await screen.findByText(recalculate.uncertain)).toBeInTheDocument()
    await settle()
    expect(posts(calls)).toHaveLength(1)
    expect(screen.queryByText(/reavaliada/)).not.toBeInTheDocument()
  })

  it('um 403 diz que nada foi feito', async () => {
    open('/supervision', { [RECALCULATE]: { status: 403 } })

    await start()

    expect(await screen.findByText(recalculate.forbidden)).toBeInTheDocument()
  })

  it('se a sessão termina com o envio em voo, a resposta não gera aviso', async () => {
    let answer: (reply: StubReply) => void = () => {}
    open('/supervision', {
      [RECALCULATE]: () => new Promise<StubReply>((resolve) => (answer = resolve)),
    })
    await start()

    act(() => useSessionStore.getState().signOut())
    await act(async () => answer({ status: 500 }))
    await settle()

    expect(screen.queryByText(recalculate.uncertain)).not.toBeInTheDocument()
  })
})

describe('ID da conta nas configurações', () => {
  it.each([ADMIN, MEMBER])('mostra e copia o ID de %o', async (me) => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText)
    open('/settings', {}, me)

    const profile = (await heading(settings.profile.title)).parentElement!
    expect(within(profile).getByText(settings.profile.accountId)).toBeInTheDocument()
    expect(within(profile).getByText(me.id)).toBeInTheDocument()

    await user.click(
      within(profile).getByRole('button', { name: `Copiar ${settings.profile.accountId}` }),
    )

    expect(writeText).toHaveBeenCalledWith(me.id)
  })
})
