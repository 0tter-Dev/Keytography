import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import ptBR from '@/i18n/locales/pt-BR.json'
import { stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { useSessionStore } from './session-store'

const { auth } = ptBR
const TOKEN = 'A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

/** As duas telas que recebem o link do e-mail (keytography-025). */
const screens = [
  {
    name: 'verificação de e-mail',
    path: '/verify-email',
    call: 'POST /auth/verify-email',
    tokenLabel: auth.fields.verificationToken,
    submit: auth.verifyEmail.submit,
    fillRest: async () => {},
    body: (token: string) => ({ token }),
  },
  {
    name: 'redefinição de senha',
    path: '/reset-password',
    call: 'POST /auth/reset-password',
    tokenLabel: auth.fields.resetToken,
    submit: auth.resetPassword.submit,
    fillRest: async () => {
      await userEvent.type(screen.getByLabelText(auth.fields.newPassword), 'nova-senha-123')
      await userEvent.type(screen.getByLabelText(auth.fields.confirmPassword), 'nova-senha-123')
    },
    body: (token: string) => ({ token, newPassword: 'nova-senha-123' }),
  },
]

describe.each(screens)('link do e-mail em $name', (screen_) => {
  const { path, call, tokenLabel, submit, fillRest, body } = screen_

  beforeEach(() => {
    useSessionStore.getState().expire()
  })

  it('preenche o campo, tira o fragmento do endereço pelo roteador e não envia nada', async () => {
    const { calls } = stubApi({ [call]: { body: { message: 'ok' } } })
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const { router } = renderRoutes(routes, `${path}#token=${TOKEN}`)

    await waitFor(() => expect(screen.getByLabelText(tokenLabel)).toHaveValue(TOKEN))

    expect(router.state.location.hash).toBe('')
    expect(router.state.location.pathname).toBe(path)
    expect(router.state.historyAction).toBe('REPLACE')
    expect(replaceState).not.toHaveBeenCalled()
    await settle()
    // Nada é enviado até a pessoa confirmar (nem o token, em nenhuma requisição).
    expect(calls.filter((c) => c.path.startsWith('/auth/') && c.path !== '/auth/refresh')).toEqual(
      [],
    )
    expect(JSON.stringify(calls)).not.toContain(TOKEN)
  })

  it('confirma só depois do clique, com o token lido', async () => {
    const { calls } = stubApi({ [call]: { body: { message: 'ok' } } })
    renderRoutes(routes, `${path}#token=${TOKEN}`)
    await waitFor(() => expect(screen.getByLabelText(tokenLabel)).toHaveValue(TOKEN))
    await fillRest()

    await userEvent.click(screen.getByRole('button', { name: submit }))

    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === call.split(' ')[1])).toBe(true),
    )
    const sent = calls.find((c) => c.path === call.split(' ')[1])
    expect(sent?.body).toEqual(body(TOKEN))
  })

  it.each([
    ['curto', `#token=${TOKEN.slice(1)}`],
    ['longo', `#token=${TOKEN}0`],
    ['em minúsculas', `#token=${TOKEN.toLowerCase()}`],
    ['com Unicode', `#token=${'É'.repeat(64)}`],
    ['com parâmetro extra', `#token=${TOKEN}&x=1`],
    ['vazio', '#token='],
  ])(
    'ignora um fragmento %s: campo vazio, sem erro, e o fragmento sai do endereço',
    async (_name, hash) => {
      stubApi({})
      const { router } = renderRoutes(routes, `${path}${hash}`)

      await waitFor(() => expect(router.state.location.hash).toBe(''))

      expect(screen.getByLabelText(tokenLabel)).toHaveValue('')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(auth.validation.tokenRequired)).not.toBeInTheDocument()
    },
  )

  it('deixa como está um fragmento que não é do link (#outro) e o campo vazio', async () => {
    stubApi({})
    const { router } = renderRoutes(routes, `${path}#outro`)

    await settle()

    expect(router.state.location.hash).toBe('#outro')
    expect(screen.getByLabelText(tokenLabel)).toHaveValue('')
  })

  it('sem fragmento, a tela funciona como antes (campo vazio, token colado)', async () => {
    const { calls } = stubApi({ [call]: { body: { message: 'ok' } } })
    renderRoutes(routes, path)
    await fillRest()

    await userEvent.type(screen.getByLabelText(tokenLabel), TOKEN)
    await userEvent.click(screen.getByRole('button', { name: submit }))

    await waitFor(() => expect(calls.some((c) => c.path === call.split(' ')[1])).toBe(true))
  })

  it('o token só existe como valor do campo: nada em storage, console nem título da aba', async () => {
    stubApi({})
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    // `route-title.ts` reescreve o título a cada navegação: o valor final não prova nada, então observa cada escrita.
    const titleWrites = vi.spyOn(Document.prototype, 'title', 'set')
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method),
    )
    renderRoutes(routes, `${path}#token=${TOKEN}`)
    await waitFor(() => expect(screen.getByLabelText(tokenLabel)).toHaveValue(TOKEN))
    await settle()

    expect(setItem.mock.calls.flat().join('|')).not.toContain(TOKEN)
    expect(JSON.stringify(localStorage)).not.toContain(TOKEN)
    expect(JSON.stringify(sessionStorage)).not.toContain(TOKEN)
    expect(document.title).not.toContain(TOKEN)
    expect(titleWrites.mock.calls.flat().join('|')).not.toContain(TOKEN)
    expect(document.body.innerHTML.replace(/value="[^"]*"/g, '')).not.toContain(TOKEN)
    for (const spy of consoleSpies) {
      expect(spy.mock.calls.flat().join('|')).not.toContain(TOKEN)
    }
  })

  it('um fragmento novo com a tela já aberta preenche o campo de novo e também sai do endereço', async () => {
    stubApi({})
    const { router } = renderRoutes(routes, path)
    await settle()
    const other = 'F'.repeat(64)

    await act(() => router.navigate(`${path}#token=${other}`))

    await waitFor(() => expect(screen.getByLabelText(tokenLabel)).toHaveValue(other))
    expect(router.state.location.hash).toBe('')
  })
})

describe('reenvio da verificação em /verify-email', () => {
  const { resendVerification: resend } = auth
  const email = () => screen.getByLabelText(auth.fields.email)
  const button = () =>
    screen.getByRole('button', { name: new RegExp(`^(${resend.submit}|${resend.submitting})$`) })

  beforeEach(() => {
    useSessionStore.getState().expire()
  })

  it('envia o e-mail e mostra sempre a mesma mensagem', async () => {
    const { calls } = stubApi({
      'POST /auth/resend-verification': {
        body: { message: 'texto do servidor, que a tela não usa' },
      },
    })
    renderRoutes(routes, '/verify-email')

    await userEvent.type(email(), 'ana@example.com')
    await userEvent.click(button())

    expect(await screen.findByText(resend.sent)).toBeInTheDocument()
    expect(screen.queryByText('texto do servidor, que a tela não usa')).not.toBeInTheDocument()
    expect(calls.filter((c) => c.path === '/auth/resend-verification')).toHaveLength(1)
    expect(calls.find((c) => c.path === '/auth/resend-verification')?.body).toEqual({
      email: 'ana@example.com',
    })
  })

  it('a resposta é a mesma para conta existente e inexistente (mesmo texto na tela)', async () => {
    const texts: string[] = []
    for (const existing of ['ana@example.com', 'ninguem@example.com']) {
      stubApi({ 'POST /auth/resend-verification': { body: { message: 'ok' } } })
      const { unmount } = renderRoutes(routes, '/verify-email')
      await userEvent.type(email(), existing)
      await userEvent.click(button())
      texts.push((await screen.findByText(resend.sent)).textContent ?? '')
      unmount()
      vi.unstubAllGlobals()
    }
    expect(texts[0]).toBe(texts[1])
  })

  it('valida o e-mail no cliente e não envia nada', async () => {
    const { calls } = stubApi({})
    renderRoutes(routes, '/verify-email')

    await userEvent.type(email(), 'sem-arroba')
    await userEvent.click(button())

    expect(await screen.findByText(auth.validation.emailInvalid)).toBeInTheDocument()
    expect(calls.filter((c) => c.path === '/auth/resend-verification')).toEqual([])
  })

  describe('espera de 60 s', () => {
    async function start(reply: { status?: number; headers?: Record<string, string> } = {}) {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { calls } = stubApi({
        'POST /auth/resend-verification': { body: { message: 'ok' }, ...reply },
      })
      renderRoutes(routes, '/verify-email')
      await userEvent.type(email(), 'ana@example.com')
      await userEvent.click(button())
      return calls
    }
    const resends = (calls: { path: string }[]) =>
      calls.filter((c) => c.path === '/auth/resend-verification').length

    it('desabilita o botão por 60 s depois da resposta e o libera depois', async () => {
      const calls = await start()
      await screen.findByText(resend.sent)

      expect(button()).toBeDisabled()
      expect(screen.getByText(/Você poderá reenviar em \d+ segundos/)).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(30_000))
      expect(button()).toBeDisabled()
      await act(() => vi.advanceTimersByTimeAsync(20_000))
      expect(button()).toBeDisabled()
      expect(screen.getByText(/Você poderá reenviar em \d+ segundos?/)).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(12_000))

      expect(button()).toBeEnabled()
      expect(screen.queryByText(/Você poderá reenviar/)).not.toBeInTheDocument()
      expect(resends(calls)).toBe(1)
    })

    it('Enter no campo durante a espera não envia de novo', async () => {
      const calls = await start()
      await screen.findByText(resend.sent)

      await userEvent.type(email(), '{Enter}')
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      expect(resends(calls)).toBe(1)
    })

    it('um envio do formulário durante a espera (sem passar pelo botão) também não envia', async () => {
      const calls = await start()
      await screen.findByText(resend.sent)

      // O navegador já não faz o envio implícito com o botão desabilitado; a guarda do código cobre o resto.
      fireEvent.submit(email().closest('form') as HTMLFormElement)
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      expect(resends(calls)).toBe(1)
    })

    it('depois da espera dá para reenviar outra vez', async () => {
      const calls = await start()
      await screen.findByText(resend.sent)
      await act(() => vi.advanceTimersByTimeAsync(62_000))

      await userEvent.click(button())

      await waitFor(() => expect(resends(calls)).toBe(2))
    })

    it('o 429 mostra a mensagem do limite de tentativas e também aplica a espera', async () => {
      const calls = await start({ status: 429, headers: { 'Retry-After': '3600' } })

      expect(await screen.findByRole('alert')).toHaveTextContent(
        auth.errors.rateLimitedWait_other.replace('{{count}}', '60'),
      )
      expect(screen.queryByText(resend.sent)).not.toBeInTheDocument()
      expect(button()).toBeDisabled()
      expect(resends(calls)).toBe(1)
    })

    it('a contagem não é uma região ativa: o leitor de tela não a anuncia a cada segundo', async () => {
      await start()
      await screen.findByText(resend.sent)

      const countdown = screen.getByText(/Você poderá reenviar em \d+ segundos/)
      expect(countdown.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull()
      // O anúncio é o aviso de sucesso.
      expect(screen.getByText(resend.sent).closest('[role="status"]')).not.toBeNull()
    })
  })

  it('uma falha de rede mostra o erro e não impõe espera', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('rede fora do ar')
      }),
    )
    renderRoutes(routes, '/verify-email')
    await userEvent.type(email(), 'ana@example.com')

    await userEvent.click(button())

    expect(await screen.findByRole('alert')).toHaveTextContent(auth.errors.network)
    expect(button()).toBeEnabled()
    expect(screen.queryByText(/Você poderá reenviar/)).not.toBeInTheDocument()
  })

  it('um clique duplo envia um único pedido e o botão fica desabilitado durante ele', async () => {
    let release: (() => void) | undefined
    const { calls } = stubApi({
      'POST /auth/resend-verification': () =>
        new Promise((resolve) => {
          release = () => resolve({ body: { message: 'ok' } })
        }),
    })
    renderRoutes(routes, '/verify-email')
    await userEvent.type(email(), 'ana@example.com')

    await userEvent.dblClick(button())

    await waitFor(() => expect(button()).toBeDisabled())
    expect(calls.filter((c) => c.path === '/auth/resend-verification')).toHaveLength(1)
    await act(async () => release?.())
    expect(await screen.findByText(resend.sent)).toBeInTheDocument()
  })

  it('dois envios do formulário no mesmo instante (sem passar pelo botão) enviam um único pedido', async () => {
    let release: (() => void) | undefined
    const { calls } = stubApi({
      'POST /auth/resend-verification': () =>
        new Promise((resolve) => {
          release = () => resolve({ body: { message: 'ok' } })
        }),
    })
    renderRoutes(routes, '/verify-email')
    await userEvent.type(email(), 'ana@example.com')
    const form = email().closest('form') as HTMLFormElement

    fireEvent.submit(form)
    fireEvent.submit(form)
    await settle()

    expect(calls.filter((c) => c.path === '/auth/resend-verification')).toHaveLength(1)
    await act(async () => release?.())
    expect(await screen.findByText(resend.sent)).toBeInTheDocument()
  })
})

describe('atalho do login para e-mail não verificado', () => {
  it('continua sendo um link para /verify-email, sem formulário de reenvio e sem levar o login digitado', async () => {
    stubApi({ 'POST /auth/login': { status: 403 } })
    const { router } = renderRoutes(routes, '/login')
    await userEvent.type(screen.getByLabelText(auth.fields.login), 'ana@example.com')
    await userEvent.type(screen.getByLabelText(auth.fields.password), 'senha-forte-123')
    await userEvent.click(screen.getByRole('button', { name: auth.login.submit }))

    const link = await screen.findByRole('link', { name: auth.login.verifyEmailLink })
    expect(
      screen.queryByRole('button', { name: auth.resendVerification.submit }),
    ).not.toBeInTheDocument()
    await userEvent.click(link)

    expect(await screen.findByRole('heading', { name: auth.verifyEmail.title })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/verify-email')
    expect(router.state.location.search).toBe('')
    expect(router.state.location.hash).toBe('')
    expect(router.state.location.state).toBeNull()
    expect(screen.getByLabelText(auth.fields.email)).toHaveValue('')
  })
})
