import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi, type StubReply } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'

/**
 * Dois disparos no mesmo instante, antes de a tela atualizar: cada envio de autenticação chama a
 * API uma vez só (ADR-0007, item 8).
 */

const { auth } = ptBR
const ME = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Member' }

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Os dois cliques saem no mesmo `act`: nada renderiza entre um e outro. */
function clickTwice(element: HTMLElement) {
  act(() => {
    fireEvent.click(element)
    fireEvent.click(element)
  })
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

/** Resposta que só chega quando o teste chama `release`. */
function held(reply: StubReply) {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    release: () => release(),
    handler: async () => {
      await gate
      return reply
    },
  }
}

const count = (calls: { path: string }[], path: string) =>
  calls.filter((call) => call.path === path).length

const forms = [
  {
    screen: 'login',
    route: '/login',
    path: '/auth/login',
    submit: auth.login.submit,
    submitting: auth.login.submitting,
    fields: { [auth.fields.login]: 'ana', [auth.fields.password]: 'Senha-Teste-123!' },
  },
  {
    screen: 'registro',
    route: '/register',
    path: '/auth/register',
    submit: auth.register.submit,
    submitting: auth.register.submitting,
    fields: {
      [auth.fields.login]: 'ana',
      [auth.fields.email]: 'ana@example.com',
      [auth.fields.password]: 'Senha-Teste-123!',
      [auth.fields.confirmPassword]: 'Senha-Teste-123!',
    },
  },
  {
    screen: 'esqueci a senha',
    route: '/forgot-password',
    path: '/auth/forgot-password',
    submit: auth.forgotPassword.submit,
    submitting: auth.forgotPassword.submitting,
    fields: { [auth.fields.email]: 'ana@example.com' },
  },
  {
    screen: 'redefinir a senha',
    route: '/reset-password',
    path: '/auth/reset-password',
    submit: auth.resetPassword.submit,
    submitting: auth.resetPassword.submitting,
    fields: {
      [auth.fields.resetToken]: 'token-de-teste',
      [auth.fields.newPassword]: 'Senha-Teste-123!',
      [auth.fields.confirmPassword]: 'Senha-Teste-123!',
    },
  },
  {
    screen: 'confirmar e-mail',
    route: '/verify-email',
    path: '/auth/verify-email',
    submit: auth.verifyEmail.submit,
    submitting: auth.verifyEmail.submitting,
    fields: { [auth.fields.verificationToken]: 'token-de-teste' },
  },
]

describe('dois disparos no mesmo instante', () => {
  it.each(forms)(
    '$screen: uma chamada, o botão segue desabilitado, e depois dá para tentar de novo',
    async ({ route, path, submit, submitting, fields }) => {
      const first = held({ status: 500 })
      const { calls } = stubApi({
        'POST /auth/refresh': { status: 401 },
        [`POST ${path}`]: first.handler,
      })
      renderRoutes(routes, route, { restored: false })
      await screen.findByRole('button', { name: submit })
      for (const [label, value] of Object.entries(fields)) {
        await userEvent.type(screen.getByLabelText(label), value)
      }

      clickTwice(screen.getByRole('button', { name: submit }))
      await settle()

      expect(count(calls, path)).toBe(1)
      expect(screen.getByRole('button', { name: submitting })).toBeDisabled()

      first.release()
      await userEvent.click(await screen.findByRole('button', { name: submit }))
      await waitFor(() => expect(count(calls, path)).toBe(2))
    },
  )

  it('sair: uma chamada', async () => {
    signInForTest('jwt-da-ana', undefined, ME)
    const logout = held({ status: 204 })
    const { calls } = stubApi({
      'GET /health': { body: { status: 'healthy', checks: [] } },
      'GET /auth/me': { body: ME },
      'POST /auth/logout': logout.handler,
    })
    const { router } = renderRoutes(routes, '/')

    clickTwice(await screen.findByRole('button', { name: ptBR.nav.logout }))
    await settle()

    expect(count(calls, '/auth/logout')).toBe(1)
    logout.release()
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
