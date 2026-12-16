import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DENSITIES, type VaultDensity } from '@/features/theme/appearance'
import { useAppearanceStore } from '@/features/theme/theme-store'
import ptBR from '@/i18n/locales/pt-BR.json'
import { ENTRY, ID, ID2, callsTo, detailHandler, listItem, renderVault } from './vault-test-support'

const { list } = ptBR.vault
const OTHER_ENTRY = { ...ENTRY, id: ID2, title: 'E-mail', login: null }
const ENTRIES = { body: [listItem(ENTRY), listItem(OTHER_ENTRY)] }

afterEach(() => vi.unstubAllGlobals())

function openList(density: VaultDensity) {
  useAppearanceStore.getState().setDensity(density)
  return renderVault({
    'GET /vault/entries': ENTRIES,
    [`GET /vault/entries/${ID}`]: detailHandler(ENTRY),
  })
}

/** Os links para entradas, na ordem em que aparecem. */
const entryLinks = () =>
  screen
    .getAllByRole('link')
    .filter((link) => [ID, ID2].some((id) => link.getAttribute('href') === `/vault/${id}`))

const bankLink = () => screen.findByRole('link', { name: new RegExp(ENTRY.title) })

describe.each(DENSITIES)('densidade %s', (density) => {
  it('mostra as mesmas entradas, na mesma ordem, sem senha nem leitura de detalhe', async () => {
    const { calls } = openList(density)
    await bankLink()

    expect(entryLinks().map((link) => link.getAttribute('href'))).toEqual([
      `/vault/${ID}`,
      `/vault/${ID2}`,
    ])
    expect(screen.getByText(OTHER_ENTRY.title)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(ENTRY.password)
    expect(callsTo(calls, 'GET', `/vault/entries/${ID}`)).toHaveLength(0)
  })

  it.each(['mouse', 'teclado'])('leva ao detalhe por %s', async (input) => {
    const { router } = openList(density)
    const link = await bankLink()

    if (input === 'mouse') {
      await userEvent.click(link)
    } else {
      link.focus()
      await userEvent.keyboard('{Enter}')
    }

    expect(router.state.location.pathname).toBe(`/vault/${ID}`)
  })
})

describe('o que cada formato mostra', () => {
  it('lista: login e data em uma coluna', async () => {
    openList('list')
    await bankLink()

    expect(screen.getByText(ENTRY.login!)).toBeInTheDocument()
    expect(screen.getByText(list.noLogin)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(entryLinks()[0]!.closest('ul')).not.toHaveClass('sm:grid-cols-2')
  })

  it('tabela: colunas de título, login e atualização', async () => {
    openList('table')
    await screen.findByRole('table')

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      list.columns.title,
      list.columns.login,
      list.columns.updatedAt,
    ])
    expect(screen.getByRole('cell', { name: ENTRY.login! })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: list.noLogin })).toBeInTheDocument()
  })

  it('cards: os mesmos campos em grade', async () => {
    openList('cards')
    await bankLink()

    expect(screen.getByText(ENTRY.login!)).toBeInTheDocument()
    expect(entryLinks()[0]!.closest('ul')).toHaveClass('sm:grid-cols-2')
  })

  it('blocos: só o título', async () => {
    openList('blocks')
    await bankLink()

    expect(entryLinks().map((link) => link.textContent)).toEqual([ENTRY.title, OTHER_ENTRY.title])
  })

  it('trocar o formato não busca a lista de novo', async () => {
    const { calls } = openList('list')
    await bankLink()

    for (const density of DENSITIES) {
      act(() => useAppearanceStore.getState().setDensity(density))
    }
    // Uma busca nova sairia de forma assíncrona: espera antes de contar.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

    expect(callsTo(calls, 'GET', '/vault/entries')).toHaveLength(1)
  })

  it('a lixeira não muda', async () => {
    useAppearanceStore.getState().setDensity('table')
    renderVault({ 'GET /vault/entries/trash': ENTRIES }, '/vault/trash')

    await screen.findByText(OTHER_ENTRY.title)

    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText(ENTRY.login!)).toBeInTheDocument()
  })
})
