import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import ptBR from '@/i18n/locales/pt-BR.json'
import { signInForTest, stubApi } from '@/test/api-stub'
import { renderRoutes } from '@/test/render'
import { ENTRY, ID, detailHandler, renderVault } from './vault/vault-test-support'

const { auth, vault, settings } = ptBR
const ME = { id: 'u1', login: 'ana', email: 'ana@example.com', role: 'Member' }

afterEach(() => {
  vi.unstubAllGlobals()
})

/** O aviso de erro de envio (o único `alert` das telas abaixo). */
const errorAlert = () => screen.findByRole('alert')

describe('foco no aviso de um envio recusado', () => {
  it('login: o foco vai ao aviso e volta a ele quando o mesmo erro se repete', async () => {
    stubApi({ 'POST /auth/login': { status: 401 } })
    renderRoutes(routes, '/login')
    await userEvent.type(screen.getByLabelText(auth.fields.login), 'ana')
    await userEvent.type(screen.getByLabelText(auth.fields.password), 'senha-errada')
    const submit = screen.getByRole('button', { name: auth.login.submit })

    await userEvent.click(submit)
    expect(await errorAlert()).toHaveFocus()

    await userEvent.click(submit) // o foco sai do aviso para o botão...
    await act(async () => {})
    expect(await errorAlert()).toHaveFocus() // ...e a mesma recusa o traz de volta
  })

  it('esqueci a senha: o foco vai ao aviso', async () => {
    stubApi({ 'POST /auth/forgot-password': { status: 500 } })
    renderRoutes(routes, '/forgot-password')
    await userEvent.type(screen.getByRole('textbox'), 'ana@example.com')
    await userEvent.click(screen.getByRole('button', { name: auth.forgotPassword.submit }))

    expect(await errorAlert()).toHaveFocus()
  })

  it('troca de senha: o foco vai ao aviso, também na segunda recusa igual', async () => {
    signInForTest('jwt', 60 * 60 * 1000, ME)
    stubApi({ 'GET /auth/me': { body: ME }, 'POST /auth/change-password': { status: 500 } })
    renderRoutes(routes, '/settings')
    await userEvent.type(await screen.findByLabelText(settings.password.current), 'senha-antiga-1')
    await userEvent.type(screen.getByLabelText(settings.password.new), 'senha-nova-forte-9')
    await userEvent.type(screen.getByLabelText(settings.password.confirm), 'senha-nova-forte-9')
    const submit = screen.getByRole('button', { name: settings.password.submit })

    await userEvent.click(submit)
    expect(await errorAlert()).toHaveFocus()

    await userEvent.click(submit)
    await act(async () => {})
    expect(await errorAlert()).toHaveFocus()
  })

  it('entrada: o foco vai ao aviso, também na segunda recusa igual', async () => {
    renderVault({ 'POST /vault/entries': { status: 500 } }, '/vault/new')
    await userEvent.type(await screen.findByLabelText(vault.form.fields.title), 'Banco')
    await userEvent.type(screen.getByLabelText(vault.form.fields.password), 'segredo')
    const submit = screen.getByRole('button', { name: vault.form.submitCreate })

    await userEvent.click(submit)
    expect(await errorAlert()).toHaveFocus()

    await userEvent.click(submit)
    await act(async () => {})
    expect(await errorAlert()).toHaveFocus()
  })

  it('sem erro de envio, o foco não é movido', async () => {
    stubApi({})
    renderRoutes(routes, '/login')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })
})

describe('aviso de sucesso ao salvar uma entrada', () => {
  async function fillAndSubmit() {
    await userEvent.type(await screen.findByLabelText(vault.form.fields.title), 'Banco')
    await userEvent.type(screen.getByLabelText(vault.form.fields.password), 'segredo')
    await userEvent.click(screen.getByRole('button', { name: vault.form.submitCreate }))
  }

  it('criar: avisa depois da confirmação, no detalhe, sem o título da entrada', async () => {
    renderVault(
      {
        'POST /vault/entries': { status: 201, body: ENTRY },
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
      },
      '/vault/new',
    )
    await fillAndSubmit()

    expect(await screen.findByText(vault.form.saved)).toBeInTheDocument()
    expect(vault.form.saved).not.toContain(ENTRY.title)
  })

  it('editar: avisa também', async () => {
    renderVault(
      {
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
        [`PUT /vault/entries/${ID}`]: { status: 200, body: ENTRY },
      },
      `/vault/${ID}/edit`,
    )
    await userEvent.click(await screen.findByRole('button', { name: vault.form.submitUpdate }))

    expect(await screen.findByText(vault.form.saved)).toBeInTheDocument()
  })

  it('falha ao salvar: nenhum aviso de sucesso', async () => {
    renderVault({ 'POST /vault/entries': { status: 500 } }, '/vault/new')
    await fillAndSubmit()

    await errorAlert()
    expect(screen.queryByText(vault.form.saved)).not.toBeInTheDocument()
  })
})
