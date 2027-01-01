import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import ptBR from '@/i18n/locales/pt-BR.json'
import { stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { useSessionStore } from './session-store'

const { auth } = ptBR
const errors = auth.errors

afterEach(() => {
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

async function fill(label: string, value: string) {
  await userEvent.type(screen.getByLabelText(label), value)
}

const minutes = (count: number) =>
  (count === 1 ? errors.rateLimitedWait_one : errors.rateLimitedWait_other).replace(
    '{{count}}',
    String(count),
  )

/** As cinco telas anônimas que falam com um endpoint limitado (`keytography-023`). */
const screens = [
  {
    name: 'login',
    path: '/login',
    call: 'POST /auth/login',
    heading: auth.login.title,
    submit: auth.login.submit,
    fillForm: async () => {
      await fill(auth.fields.login, 'ana')
      await fill(auth.fields.password, 'senha-forte-123')
    },
  },
  {
    name: 'cadastro',
    path: '/register',
    call: 'POST /auth/register',
    heading: auth.register.title,
    submit: auth.register.submit,
    fillForm: async () => {
      await fill(auth.fields.login, 'ana')
      await fill(auth.fields.email, 'ana@example.com')
      await fill(auth.fields.password, 'senha-forte-123')
      await fill(auth.fields.confirmPassword, 'senha-forte-123')
    },
  },
  {
    name: 'verificação de e-mail',
    path: '/verify-email',
    call: 'POST /auth/verify-email',
    heading: auth.verifyEmail.title,
    submit: auth.verifyEmail.submit,
    fillForm: async () => {
      await fill(auth.fields.verificationToken, 'ABC123')
    },
  },
  {
    name: 'esqueci a senha',
    path: '/forgot-password',
    call: 'POST /auth/forgot-password',
    heading: auth.forgotPassword.title,
    submit: auth.forgotPassword.submit,
    fillForm: async () => {
      await fill(auth.fields.email, 'ana@example.com')
    },
  },
  {
    name: 'redefinir senha',
    path: '/reset-password',
    call: 'POST /auth/reset-password',
    heading: auth.resetPassword.title,
    submit: auth.resetPassword.submit,
    fillForm: async () => {
      await fill(auth.fields.resetToken, 'TOKEN')
      await fill(auth.fields.newPassword, 'nova-senha-123')
      await fill(auth.fields.confirmPassword, 'nova-senha-123')
    },
  },
]

describe.each(screens)('429 em $name', ({ path, call, heading, submit, fillForm }) => {
  async function submitWith(reply: { headers?: Record<string, string> }) {
    const { calls } = stubApi({ [call]: { status: 429, body: { status: 429 }, ...reply } })
    renderRoutes(routes, path)
    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: submit }))
    return calls
  }

  it('mostra a espera em minutos (Retry-After), sem mudar de tela nem reenviar', async () => {
    const calls = await submitWith({ headers: { 'Retry-After': '900' } })

    expect(await screen.findByRole('alert')).toHaveTextContent(minutes(15))
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    await settle()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([call])
  })

  it('arredonda para cima e fala no singular com 1 minuto', async () => {
    await submitWith({ headers: { 'Retry-After': '30' } })

    expect(await screen.findByRole('alert')).toHaveTextContent(minutes(1))
  })

  it.each([undefined, '0', 'abc', 'Wed, 21 Oct 2026 07:28:00 GMT'])(
    'sem um Retry-After utilizável (%s), diz "alguns minutos"',
    async (header) => {
      await submitWith({ headers: header === undefined ? {} : { 'Retry-After': header } })

      expect(await screen.findByRole('alert')).toHaveTextContent(errors.rateLimited)
    },
  )

  it('não é lido como credencial inválida, token inválido, conflito nem falha de rede', async () => {
    await submitWith({ headers: { 'Retry-After': '60' } })

    await screen.findByRole('alert')
    for (const other of [
      errors.invalidCredentials,
      errors.invalidToken,
      errors.conflict,
      errors.invalidInput,
      errors.network,
      errors.unknown,
    ]) {
      expect(screen.queryByText(other)).not.toBeInTheDocument()
    }
  })
})

describe('429 no login e a sessão', () => {
  it('não abre sessão nem marca a sessão como expirada', async () => {
    stubApi({ 'POST /auth/login': { status: 429, headers: { 'Retry-After': '120' } } })
    renderRoutes(routes, '/login')

    await fill(auth.fields.login, 'ana')
    await fill(auth.fields.password, 'senha-forte-123')
    await userEvent.click(screen.getByRole('button', { name: auth.login.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(minutes(2))
    expect(useSessionStore.getState().token).toBeNull()
    expect(useSessionStore.getState().expired).toBe(false)
    expect(screen.queryByRole('link', { name: auth.login.verifyEmailLink })).not.toBeInTheDocument()
  })
})
