import { matchPath } from 'react-router'

export type ShortcutAction =
  | 'open-search'
  | 'new-entry'
  /** A tecla é nossa, mas não há o que fazer: só impedir a ação padrão do navegador. */
  | 'swallow'

export type ShortcutContext = {
  pathname: string
  /** Preferência "atalhos de uma tecla" (`/` e `n`). */
  singleKeys: boolean
  searchOpen: boolean
  /** Algum diálogo ou a gaveta está aberto. */
  dialogOpen: boolean
  mac: boolean
}

/** Telas em que um atalho de uma tecla descartaria o que a pessoa digitou. */
const ENTRY_FORM_ROUTES = ['/vault/new', '/vault/:id/edit']

/** Onde `n` não vale: o Admin poderia achar que está criando no cofre consultado. */
const SUPERVISION_ROUTES = '/supervision/*'

/** `input` que não recebe texto: um atalho com o foco nele não atrapalha quem digita. */
const NOT_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'reset', 'submit']

export function isMac(): boolean {
  return /mac|iphone|ipad|ipod/i.test(navigator.platform)
}

function isField(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  if (target instanceof HTMLInputElement) {
    return !NOT_TEXT_INPUTS.includes(target.type)
  }
  return (
    target.closest(
      'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"]',
    ) !== null
  )
}

/** Ctrl+K (Cmd+K no macOS), sem outro modificador. */
function isSearchChord(event: KeyboardEvent, mac: boolean): boolean {
  const [main, other] = mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey]
  return main && !other && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k'
}

/**
 * Se há Ctrl, Meta ou Alt "de verdade". `AltGraph` chega como Ctrl+Alt no Windows e é só o jeito de
 * digitar o caractere em alguns teclados.
 */
function hasModifier(event: KeyboardEvent): boolean {
  if (event.metaKey) {
    return true
  }
  return (event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')
}

/** O que uma tecla faz no contexto dado; `null`: não é atalho aqui, o navegador segue normal. */
export function shortcutFor(event: KeyboardEvent, context: ShortcutContext): ShortcutAction | null {
  // Já tratada por outro componente, ou parte de uma composição de texto (IME).
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
    return null
  }

  if (isSearchChord(event, context.mac)) {
    if (context.searchOpen) {
      return 'swallow'
    }
    if (context.dialogOpen) {
      return null
    }
    return event.repeat ? 'swallow' : 'open-search'
  }

  if (
    !context.singleKeys ||
    context.dialogOpen ||
    event.repeat ||
    hasModifier(event) ||
    isField(event.target) ||
    ENTRY_FORM_ROUTES.some((route) => matchPath(route, context.pathname))
  ) {
    return null
  }
  if (event.key === '/') {
    return 'open-search'
  }
  // `N` sem Shift é Caps Lock.
  if (event.key.toLowerCase() === 'n' && !event.shiftKey) {
    return matchPath(SUPERVISION_ROUTES, context.pathname) ? null : 'new-entry'
  }
  return null
}
