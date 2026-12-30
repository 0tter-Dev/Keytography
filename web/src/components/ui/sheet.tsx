import { Dialog } from 'radix-ui'
import type { ComponentProps } from 'react'
import { focusAlreadyMoved } from '@/lib/focus'
import { cn } from '@/lib/utils'

/**
 * Painel lateral (drawer) acessível, baseado no Dialog do Radix. Usado pela navegação mobile. Ao
 * fechar, o Radix devolve o foco ao botão que o abriu, a menos que a tela já tenha levado o foco a
 * outro lugar (navegar por um link da gaveta leva o foco ao conteúdo da tela nova).
 */
export const Sheet = Dialog.Root
export const SheetTrigger = Dialog.Trigger
export const SheetClose = Dialog.Close
export const SheetTitle = Dialog.Title
export const SheetDescription = Dialog.Description

export function SheetContent({
  className,
  children,
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof Dialog.Content>) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/40 data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
      <Dialog.Content
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-4 border-r border-border bg-surface p-4 text-surface-foreground shadow-lg data-[state=closed]:animate-drawer-out data-[state=open]:animate-drawer-in',
          className,
        )}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event)
          if (focusAlreadyMoved()) {
            event.preventDefault()
          }
        }}
        {...props}
      >
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  )
}
