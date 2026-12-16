import { fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isMac, shortcutFor, type ShortcutContext } from './shortcuts'

const CONTEXT: ShortcutContext = {
  pathname: '/',
  singleKeys: true,
  searchOpen: false,
  dialogOpen: false,
  mac: false,
}

/** O que `shortcutFor` decide para um `keydown` real disparado em `target`. */
function press(
  init: KeyboardEventInit & { keyCode?: number },
  context: Partial<ShortcutContext> = {},
  target: Element = document.body,
) {
  let action: ReturnType<typeof shortcutFor> | undefined
  const listener = (event: KeyboardEvent) => {
    action = shortcutFor(event, { ...CONTEXT, ...context })
  }
  window.addEventListener('keydown', listener)
  fireEvent.keyDown(target, init)
  window.removeEventListener('keydown', listener)
  return action
}

function mount(html: string): Element {
  document.body.innerHTML = html
  return document.body.querySelector('[data-target]')!
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const ctrlK = { key: 'k', ctrlKey: true }

describe('abrir a busca com Ctrl/Cmd+K', () => {
  it('Ctrl+K fora do macOS e Cmd+K no macOS, sem outros modificadores', () => {
    expect(press(ctrlK)).toBe('open-search')
    expect(press({ key: 'K', ctrlKey: true })).toBe('open-search') // Caps Lock
    expect(press({ key: 'k', metaKey: true }, { mac: true })).toBe('open-search')

    expect(press({ key: 'k', metaKey: true })).toBeNull()
    expect(press(ctrlK, { mac: true })).toBeNull()
    expect(press({ ...ctrlK, shiftKey: true })).toBeNull()
    expect(press({ ...ctrlK, altKey: true })).toBeNull()
    expect(press({ ...ctrlK, metaKey: true })).toBeNull()
  })

  it('vale dentro de um campo, nas telas de formulário e com os atalhos de uma tecla desligados', () => {
    const field = mount('<input data-target />')

    expect(press(ctrlK, {}, field)).toBe('open-search')
    expect(press(ctrlK, { pathname: '/vault/new' })).toBe('open-search')
    expect(press(ctrlK, { singleKeys: false })).toBe('open-search')
  })

  it('não faz nada com outro diálogo; com a busca aberta ou a tecla segurada, só é contida', () => {
    expect(press(ctrlK, { dialogOpen: true })).toBeNull()
    expect(press(ctrlK, { dialogOpen: true, searchOpen: true })).toBe('swallow')
    expect(press({ ...ctrlK, repeat: true })).toBe('swallow')
  })
})

describe('atalhos de uma tecla', () => {
  it('`/` abre a busca e `n` cria uma entrada', () => {
    expect(press({ key: '/' })).toBe('open-search')
    expect(press({ key: '/', shiftKey: true })).toBe('open-search') // teclados em que `/` é Shift+7
    expect(press({ key: 'n' })).toBe('new-entry')
    expect(press({ key: 'N' })).toBe('new-entry') // Caps Lock
    expect(press({ key: 'N', shiftKey: true })).toBeNull()
    expect(press({ key: 'x' })).toBeNull()
  })

  it.each([
    '<input data-target />',
    '<input type="password" data-target />',
    '<input type="search" data-target />',
    '<textarea data-target></textarea>',
    '<select data-target></select>',
    '<div contenteditable="true"><span data-target></span></div>',
    '<div role="combobox" data-target></div>',
    '<div role="textbox" data-target></div>',
    '<ul role="listbox"><li data-target></li></ul>',
  ])('não dispara com o foco em %s', (html) => {
    const field = mount(html)

    expect(press({ key: '/' }, {}, field)).toBeNull()
    expect(press({ key: 'n' }, {}, field)).toBeNull()
  })

  it.each([
    '<input type="checkbox" data-target />',
    '<button data-target></button>',
    '<a href="/" data-target></a>',
    '<div contenteditable="false" data-target></div>',
  ])('dispara com o foco em %s, que não recebe texto', (html) => {
    expect(press({ key: 'n' }, {}, mount(html))).toBe('new-entry')
  })

  it.each([
    { ctrlKey: true },
    { altKey: true },
    { metaKey: true },
    { repeat: true },
    { isComposing: true },
    { keyCode: 229 },
  ])('não dispara com %j', (extra) => {
    expect(press({ key: '/', ...extra })).toBeNull()
    expect(press({ key: 'n', ...extra })).toBeNull()
  })

  it('AltGr, que no Windows chega como Ctrl+Alt, não conta como modificador', () => {
    const altGr = { key: '/', ctrlKey: true, altKey: true, modifierAltGraph: true }

    expect(press(altGr)).toBe('open-search')
  })

  it('não dispara se outro componente já tratou a tecla', () => {
    const button = mount('<button data-target></button>')
    button.addEventListener('keydown', (event) => event.preventDefault())

    expect(press({ key: '/' }, {}, button)).toBeNull()
    expect(press(ctrlK, {}, button)).toBeNull()
  })

  it('não dispara desligado nem com um diálogo aberto', () => {
    for (const context of [{ singleKeys: false }, { dialogOpen: true }]) {
      expect(press({ key: '/' }, context)).toBeNull()
      expect(press({ key: 'n' }, context)).toBeNull()
    }
  })

  it.each(['/vault/new', '/vault/abc/edit', '/Vault/New', '/vault/new/'])(
    'não dispara na tela de formulário %s',
    (pathname) => {
      expect(press({ key: '/' }, { pathname })).toBeNull()
      expect(press({ key: 'n' }, { pathname })).toBeNull()
    },
  )

  it.each(['/supervision', '/supervision/u2', '/supervision/u2/entries/e1'])(
    '`n` não dispara em %s; `/` sim',
    (pathname) => {
      expect(press({ key: 'n' }, { pathname })).toBeNull()
      expect(press({ key: '/' }, { pathname })).toBe('open-search')
    },
  )
})

describe('isMac', () => {
  it.each([
    ['MacIntel', true],
    ['iPad', true],
    ['Win32', false],
    ['Linux x86_64', false],
  ])('%s → %s', (platform, expected) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)

    expect(isMac()).toBe(expected)
  })
})
