import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ptBR from '@/i18n/locales/pt-BR.json'
import { ENTRY, listItem, renderVault } from './vault-test-support'

const { vault } = ptBR
const IDS = [
  '33333333-3333-4333-8333-333333333331',
  '33333333-3333-4333-8333-333333333332',
  '33333333-3333-4333-8333-333333333333',
]
const ITEMS = ['Alfa', 'Beta', 'Gama'].map((title, i) =>
  listItem({ ...ENTRY, id: IDS[i]!, title, login: null }),
)

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Lixeira com as três entradas; restaurar ou excluir uma a tira da lista (como a API faz). */
function renderTrash(overrides: Record<string, () => { status: number }> = {}) {
  const gone = new Set<string>()
  const handlers: Parameters<typeof renderVault>[0] = {
    'GET /vault/entries/trash': () => ({ body: ITEMS.filter((item) => !gone.has(item.id)) }),
  }
  for (const id of IDS) {
    handlers[`POST /vault/entries/${id}/restore`] = () => {
      gone.add(id)
      return { status: 204 }
    }
    handlers[`DELETE /vault/entries/${id}/permanent`] = () => {
      gone.add(id)
      return { status: 204 }
    }
  }
  return renderVault({ ...handlers, ...overrides }, '/vault/trash')
}

const restoreButton = (title: string) =>
  screen.findByRole('button', { name: new RegExp(`${vault.trash.restore}: ${title}`) })

describe('foco depois que uma entrada sai da lixeira', () => {
  it('restaurar a do meio leva o foco ao botão da que ocupou o lugar', async () => {
    renderTrash()
    await userEvent.click(await restoreButton('Beta'))

    await waitFor(() => expect(screen.queryByText('Beta')).not.toBeInTheDocument())
    expect(
      screen.getByRole('button', { name: new RegExp(`${vault.trash.restore}: Gama`) }),
    ).toHaveFocus()
  })

  it('restaurar a última leva o foco à anterior', async () => {
    renderTrash()
    await userEvent.click(await restoreButton('Gama'))

    await waitFor(() => expect(screen.queryByText('Gama')).not.toBeInTheDocument())
    expect(
      screen.getByRole('button', { name: new RegExp(`${vault.trash.restore}: Beta`) }),
    ).toHaveFocus()
  })

  it('restaurar a única leva o foco ao título da tela', async () => {
    renderVault(
      (() => {
        let restored = false
        return {
          'GET /vault/entries/trash': () => ({ body: restored ? [] : [ITEMS[0]!] }),
          [`POST /vault/entries/${IDS[0]}/restore`]: () => {
            restored = true
            return { status: 204 }
          },
        }
      })(),
      '/vault/trash',
    )
    await userEvent.click(await restoreButton('Alfa'))

    expect(await screen.findByText(vault.trash.empty.title)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: vault.trash.title })).toHaveFocus()
  })

  it('excluir de vez também leva o foco à entrada que ocupou o lugar', async () => {
    renderTrash()
    await userEvent.click(
      await screen.findByRole('button', { name: /Excluir definitivamente: Alfa/ }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(
      within(dialog).getByLabelText(vault.confirmDelete.label),
      vault.confirmDelete.word,
    )
    await userEvent.click(within(dialog).getByRole('button', { name: vault.confirmDelete.confirm }))

    await waitFor(() => expect(screen.queryByText('Alfa')).not.toBeInTheDocument())
    expect(
      screen.getByRole('button', { name: new RegExp(`${vault.trash.restore}: Beta`) }),
    ).toHaveFocus()
  })

  it('restaurar que falha não move o foco para outra entrada', async () => {
    renderTrash({ [`POST /vault/entries/${IDS[1]}/restore`]: () => ({ status: 500 }) })
    const button = await restoreButton('Beta')
    await userEvent.click(button)

    expect(await screen.findByText(vault.trash.restoreFailed)).toBeInTheDocument()
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: new RegExp(`${vault.trash.restore}: Gama`) }),
    ).not.toHaveFocus()
  })
})
