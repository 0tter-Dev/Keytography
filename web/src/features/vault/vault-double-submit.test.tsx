import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ptBR from '@/i18n/locales/pt-BR.json'
import { ENTRY, ID, ID2, callsTo, detailHandler, listItem, renderVault } from './vault-test-support'

/**
 * Dois disparos no mesmo instante, antes de a tela atualizar (o botão ainda não foi desabilitado):
 * cada ação que grava no cofre chama a API uma vez só (ADR-0007, item 8).
 */

const { vault } = ptBR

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
function held(reply: { status?: number; body?: unknown }) {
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

const trashed = { ...ENTRY, id: ID2, title: 'Streaming' }

async function openCreateForm(handler: ReturnType<typeof held>['handler']) {
  const view = renderVault(
    { 'POST /vault/entries': handler, [`GET /vault/entries/${ID}`]: detailHandler(ENTRY) },
    '/vault/new',
  )
  await userEvent.type(await screen.findByLabelText(vault.form.fields.title), 'Banco')
  await userEvent.type(screen.getByLabelText(vault.form.fields.password), 'x')
  return view
}

describe('dois disparos no mesmo instante', () => {
  it('criar entrada envia um POST, e o botão segue desabilitado até a resposta', async () => {
    const save = held({ status: 201, body: ENTRY })
    const { calls, router } = await openCreateForm(save.handler)

    clickTwice(screen.getByRole('button', { name: vault.form.submitCreate }))
    await settle()

    expect(callsTo(calls, 'POST', '/vault/entries')).toHaveLength(1)
    expect(screen.getByRole('button', { name: vault.form.submitting })).toBeDisabled()

    save.release()
    await waitFor(() => expect(router.state.location.pathname).toBe(`/vault/${ID}`))
  })

  it('criar: depois de uma falha dá para tentar de novo (nada fica travado)', async () => {
    const { calls } = await openCreateForm(async () => ({ status: 500 }))
    const submit = () => screen.getByRole('button', { name: vault.form.submitCreate })

    clickTwice(submit())
    await screen.findByRole('alert')
    await userEvent.click(submit())

    await waitFor(() => expect(callsTo(calls, 'POST', '/vault/entries')).toHaveLength(2))
  })

  it('salvar uma edição envia um PUT', async () => {
    const save = held({ body: ENTRY })
    const { calls } = renderVault(
      {
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
        [`PUT /vault/entries/${ID}`]: save.handler,
      },
      `/vault/${ID}/edit`,
    )

    clickTwice(await screen.findByRole('button', { name: vault.form.submitUpdate }))
    await settle()

    expect(callsTo(calls, 'PUT', `/vault/entries/${ID}`)).toHaveLength(1)
    save.release()
    await settle()
  })

  it('mover para a lixeira envia um DELETE', async () => {
    const remove = held({ status: 204 })
    const { calls } = renderVault(
      {
        [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
        [`DELETE /vault/entries/${ID}`]: remove.handler,
        'GET /vault/entries': { body: [] },
      },
      `/vault/${ID}`,
    )
    await userEvent.click(await screen.findByRole('button', { name: vault.detail.delete }))
    const dialog = await screen.findByRole('dialog')

    clickTwice(within(dialog).getByRole('button', { name: vault.detail.confirmTrash.confirm }))
    await settle()

    expect(callsTo(calls, 'DELETE', `/vault/entries/${ID}`)).toHaveLength(1)
    remove.release()
    await settle()
  })

  it('restaurar envia um POST, e o seguinte funciona', async () => {
    const restore = held({ status: 204 })
    const { calls } = renderVault(
      {
        'GET /vault/entries/trash': { body: [listItem(trashed)] },
        [`POST /vault/entries/${ID2}/restore`]: restore.handler,
      },
      '/vault/trash',
    )
    const button = () => screen.getByRole('button', { name: /Restaurar: Streaming/ })
    await screen.findByRole('button', { name: /Restaurar: Streaming/ })

    clickTwice(button())
    await settle()
    expect(callsTo(calls, 'POST', `/vault/entries/${ID2}/restore`)).toHaveLength(1)

    restore.release()
    await waitFor(() => expect(button()).toBeEnabled())
    await userEvent.click(button())
    await waitFor(() =>
      expect(callsTo(calls, 'POST', `/vault/entries/${ID2}/restore`)).toHaveLength(2),
    )
  })

  it('excluir definitivamente envia um DELETE', async () => {
    const remove = held({ status: 204 })
    const { calls } = renderVault(
      {
        'GET /vault/entries/trash': { body: [listItem(trashed)] },
        [`DELETE /vault/entries/${ID2}/permanent`]: remove.handler,
      },
      '/vault/trash',
    )
    await userEvent.click(
      await screen.findByRole('button', { name: /Excluir definitivamente: Streaming/ }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(
      within(dialog).getByLabelText(vault.confirmDelete.label),
      vault.confirmDelete.word,
    )

    clickTwice(within(dialog).getByRole('button', { name: vault.confirmDelete.confirm }))
    await settle()

    expect(callsTo(calls, 'DELETE', `/vault/entries/${ID2}/permanent`)).toHaveLength(1)
    remove.release()
    await settle()
  })
})
