import { Dialog as DialogPrimitive } from 'radix-ui'
import { useRef, type ComponentProps } from 'react'
import { focusAlreadyMoved } from '@/lib/focus'
import { cn } from '@/lib/utils'

/** Diálogo modal acessível (foco preso, `Esc`, ARIA), baseado no Dialog do Radix. Agnóstico de domínio. */
export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close
export const DialogTitle = DialogPrimitive.Title
export const DialogDescription = DialogPrimitive.Description

/**
 * Conteúdo do diálogo. Ao fechar, devolve o foco ao elemento que o tinha quando o diálogo abriu:
 * o Radix só faz isso sozinho com um `DialogTrigger`, e vários diálogos daqui abrem por estado
 * (botão que muda um `open`), o que deixava o foco no `body`. Quem passa `onCloseAutoFocus` e o
 * cancela (`preventDefault`) decide sozinho para onde o foco vai. Se a tela já levou o foco a outro
 * elemento (navegar a partir do diálogo leva o foco ao conteúdo da tela nova), ele não é tirado de lá.
 */
export function DialogContent({
  className,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  const opener = useRef<Element | null>(null)
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-foreground/40 data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-border bg-surface p-6 text-surface-foreground shadow-lg',
          className,
        )}
        onOpenAutoFocus={(event) => {
          // Antes de o Radix levar o foco para dentro: ainda é o elemento que abriu o diálogo.
          opener.current = document.activeElement
          onOpenAutoFocus?.(event)
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event)
          const target = opener.current
          opener.current = null
          if (event.defaultPrevented) {
            return
          }
          if (focusAlreadyMoved()) {
            event.preventDefault()
          } else if (target instanceof HTMLElement && target.isConnected) {
            event.preventDefault()
            target.focus()
          }
        }}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
