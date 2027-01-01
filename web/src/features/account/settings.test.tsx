import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { useSessionStore } from '@/features/auth/session-store'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi, type StubReply } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'

const { settings, auth } = ptBR
const { password, sessions } = settings
const ME = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Member' }
const BIA = { id: 'u2', login: 'bia', email: 'bia@example.com', role: 'Admin' }
const OLD = 'Senha-Antiga-123!'
const NEW = 'Senha-Nova-456!'
const CHANGE = 'POST /auth/change-password'
const LOGOUT_ALL = 'POST /auth/logout-all'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

type Handlers = Parameters<typeof stubApi>[0]

function openSettings(handlers: Handlers = {}, me: typeof ME = ME) {
  signInForTest('jwt-da-ana', undefined, me)
  const api = stubApi({
    'GET /auth/me': { body: me },
    'GET /health': { body: { status: 'healthy', checks: [] } },
    ...handlers,
  })
  return { ...api, ...renderRoutes(routes, '/settings') }
}

const field = (label: string) => screen.getByLabelText(label)
const submitButton = () => screen.getByRole('button', { name: password.submit })

async function fill(current = OLD, next = NEW, confirm = next) {
  if (current) await userEvent.type(field(password.current), current)
  if (next) await userEvent.type(field(password.new), next)
  if (confirm) await userEvent.type(field(password.confirm), confirm)
}

async function submit(current = OLD, next = NEW, confirm = next) {
  await fill(current, next, confirm)
  await userEvent.click(submitButton())
}

const callsTo = <T extends { path: string }>(calls: T[], path: string) =>
  calls.filter((call) => call.path === path)

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

function expectFieldValues(current: string, next: string, confirm: string) {
  expect(field(password.current)).toHaveValue(current)
  expect(field(password.new)).toHaveValue(next)
  expect(field(password.confirm)).toHaveValue(confirm)
}

describe('perfil', () => {
  it.each([
    [ME, settings.profile.roles.member],
    [BIA, settings.profile.roles.admin],
  ])('mostra login, e-mail e perfil de acesso de %o, sem edição', async (me, role) => {
    openSettings({}, me)

    const profile = (await screen.findByRole('heading', { name: settings.profile.title }))
      .parentElement!
    for (const text of [me.login, me.email, role]) {
      expect(within(profile).getByText(text)).toBeInTheDocument()
    }
    expect(within(profile).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('sem sessão, a rota leva ao login', async () => {
    stubApi({})
    const { router } = renderRoutes(routes, '/settings')

    expect(await screen.findByRole('heading', { name: auth.login.title })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })
})

describe('alterar senha', () => {
  it('envia a senha atual e a nova, avisa do sucesso e limpa os campos sem sair', async () => {
    const { calls, router } = openSettings({ [CHANGE]: { status: 204 } })

    await submit()

    expect(await screen.findByText(password.success)).toBeInTheDocument()
    const [call] = callsTo(calls, '/auth/change-password')
    expect(call?.body).toEqual({ currentPassword: OLD, newPassword: NEW })
    expect(call?.headers.get('Authorization')).toBe('Bearer jwt-da-ana')
    expectFieldValues('', '', '')
    expect(router.state.location.pathname).toBe('/settings')
    expect(useSessionStore.getState().token).toBe('jwt-da-ana')
  })

  it('as senhas não vão para storage, URL, console nem cache de consultas ou mutações', async () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method),
    )
    const { client, router } = openSettings({ [CHANGE]: { status: 204 } })

    await submit()
    await screen.findByText(password.success)

    const everything = JSON.stringify([
      writes.mock.calls,
      { ...localStorage },
      { ...sessionStorage },
      router.state.location,
      logs.map((spy) => spy.mock.calls),
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
      client
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
    ])
    expect(everything).not.toContain(OLD)
    expect(everything).not.toContain(NEW)
  })

  it('senha atual errada aparece no campo, sem desconectar nem renovar a sessão', async () => {
    const { calls, router } = openSettings({
      [CHANGE]: { status: 400, body: { errors: { currentPassword: ['não'] } } },
    })

    await submit()

    expect(await screen.findByText(password.errors.wrongCurrent)).toBeInTheDocument()
    expect(field(password.current)).toHaveAttribute('aria-invalid', 'true')
    expectFieldValues(OLD, NEW, NEW)
    expect(router.state.location.pathname).toBe('/settings')
    expect(useSessionStore.getState().token).toBe('jwt-da-ana')
    expect(callsTo(calls, '/auth/change-password')).toHaveLength(1)
    expect(callsTo(calls, '/auth/refresh')).toHaveLength(0)
  })

  it.each([
    ['sem a senha atual', '', NEW, NEW, password.validation.currentRequired],
    ['nova curta', OLD, 'curta', 'curta', auth.validation.passwordMin.replace('{{min}}', '8')],
    ['nova igual à atual', OLD, OLD, OLD, password.validation.sameAsCurrent],
    ['confirmação diferente', OLD, NEW, 'Outra-789!', auth.validation.passwordMismatch],
  ])('%s: avisa e não envia', async (_case, current, next, confirm, message) => {
    const { calls } = openSettings({ [CHANGE]: { status: 204 } })

    await submit(current, next, confirm)

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(callsTo(calls, '/auth/change-password')).toHaveLength(0)
  })

  it.each([
    [
      'nova recusada pela API',
      { status: 400, body: { errors: { newPassword: ['x'] } } },
      password.errors.rejected,
    ],
    ['outra troca venceu', { status: 409 }, password.errors.conflict],
    ['erro do servidor', { status: 500 }, password.errors.uncertain],
    ['gateway sem resposta', { status: 504 }, password.errors.uncertain],
    ['outra recusa', { status: 403 }, password.errors.unknown],
  ] as [string, StubReply, string][])(
    '%s: explica e mantém o que foi digitado',
    async (_c, reply, message) => {
      const { calls } = openSettings({ [CHANGE]: reply })

      await submit()

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expectFieldValues(OLD, NEW, NEW)
      expect(callsTo(calls, '/auth/change-password')).toHaveLength(1)
      expect(screen.queryByText(password.success)).not.toBeInTheDocument()
    },
  )

  it('resposta perdida: diz que a senha pode ter mudado e não reenvia', async () => {
    const { calls } = openSettings({
      [CHANGE]: () => {
        throw new TypeError('Failed to fetch')
      },
    })

    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(password.errors.uncertain)
    await settle()
    expect(callsTo(calls, '/auth/change-password')).toHaveLength(1)
  })

  it('429 do limite de tentativas: diz que nada foi alterado, mantém a sessão e os campos e não reenvia', async () => {
    const { calls } = openSettings({
      [CHANGE]: { status: 429, body: { status: 429 }, headers: { 'Retry-After': '900' } },
    })

    await submit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      password.errors.rateLimitedWait_other.replace('{{count}}', '15'),
    )
    expect(alert).toHaveTextContent('Nada foi alterado')
    expect(alert).not.toHaveTextContent(password.errors.uncertain)
    // Não derruba a sessão: nada de refresh, logout nem volta ao login; o que foi digitado continua.
    expect(useSessionStore.getState().token).toBe('jwt-da-ana')
    expect(useSessionStore.getState().expired).toBe(false)
    expect(screen.queryByRole('heading', { name: auth.login.title })).not.toBeInTheDocument()
    expectFieldValues(OLD, NEW, NEW)
    await settle()
    expect(calls.map((call) => call.path)).not.toContain('/auth/refresh')
    expect(calls.map((call) => call.path)).not.toContain('/auth/logout')
    expect(callsTo(calls, '/auth/change-password')).toHaveLength(1)
  })

  it('429 sem Retry-After utilizável: diz "alguns minutos" e que nada foi alterado', async () => {
    openSettings({ [CHANGE]: { status: 429, headers: { 'Retry-After': 'logo' } } })

    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(password.errors.rateLimited)
    expect(password.errors.rateLimited).toContain('Nada foi alterado')
  })

  it('401 que a sessão não explica (refresh sem resposta): avisa que nada foi feito', async () => {
    openSettings({ [CHANGE]: { status: 401 }, 'POST /auth/refresh': { status: 503 } })

    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(password.errors.unauthorized)
  })

  it('dois envios antes de a tela atualizar saem como um pedido só', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { calls } = openSettings({
      [CHANGE]: async () => {
        await gate
        return { status: 204 }
      },
    })
    await fill()

    const button = submitButton()
    act(() => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    await settle()

    expect(callsTo(calls, '/auth/change-password')).toHaveLength(1)
    expect(screen.getByRole('button', { name: password.submitting })).toBeDisabled()
    release()
    expect(await screen.findByText(password.success)).toBeInTheDocument()
  })

  it('troca de conta em outra aba descarta o que estava digitado, sem enviar', async () => {
    const { calls, router } = openSettings()
    await fill()

    act(() => useSessionStore.getState().setUser(BIA))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    await act(() => router.navigate('/settings'))

    expectFieldValues('', '', '')
    expect(callsTo(calls, '/auth/change-password')).toHaveLength(0)
  })
})

describe('sair de todos os dispositivos', () => {
  const open = async () =>
    userEvent.click(await screen.findByRole('button', { name: sessions.logoutAll }))
  const confirmButton = () =>
    within(screen.getByRole('dialog')).getByRole('button', { name: sessions.confirm.confirm })

  it('só chama a API depois da confirmação', async () => {
    const { calls } = openSettings({ [LOGOUT_ALL]: { status: 204 } })

    await open()
    expect(screen.getByRole('dialog')).toHaveTextContent(sessions.confirm.description)
    await userEvent.click(screen.getByRole('button', { name: sessions.confirm.cancel }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(callsTo(calls, '/auth/logout-all')).toHaveLength(0)
    expect(useSessionStore.getState().token).toBe('jwt-da-ana')
  })

  it('confirmado pela API: leva ao login e diz que todas foram encerradas', async () => {
    const { calls, router } = openSettings({ [LOGOUT_ALL]: { status: 204 } })

    await open()
    await userEvent.click(confirmButton())

    expect(await screen.findByText(sessions.done)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(useSessionStore.getState().token).toBeNull()
    const [call] = callsTo(calls, '/auth/logout-all')
    expect(call?.credentials).toBe('include')
    expect(screen.queryByText(sessions.unconfirmed)).not.toBeInTheDocument()
  })

  it.each([
    ['401 (esta sessão não vale mais)', { status: 401 }],
    ['erro do servidor', { status: 500 }],
    ['sem resposta', null],
  ] as [string, StubReply | null][])(
    '%s: sai daqui e avisa que as outras podem continuar abertas',
    async (_case, reply) => {
      const { router } = openSettings({
        [LOGOUT_ALL]: () => {
          if (!reply) throw new TypeError('Failed to fetch')
          return reply
        },
        'POST /auth/refresh': { status: 401 },
        'POST /auth/logout': { status: 204 },
      })

      await open()
      await userEvent.click(confirmButton())

      expect(await screen.findByText(sessions.unconfirmed)).toBeInTheDocument()
      expect(screen.queryByText(sessions.done)).not.toBeInTheDocument()
      await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
      expect(useSessionStore.getState().token).toBeNull()
    },
  )

  it('dois cliques na confirmação antes de a tela atualizar saem como um pedido só', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { calls } = openSettings({
      [LOGOUT_ALL]: async () => {
        await gate
        return { status: 204 }
      },
    })
    await open()

    const button = confirmButton()
    act(() => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    await settle()

    expect(callsTo(calls, '/auth/logout-all')).toHaveLength(1)
    release()
    expect(await screen.findByText(sessions.done)).toBeInTheDocument()
  })
})
