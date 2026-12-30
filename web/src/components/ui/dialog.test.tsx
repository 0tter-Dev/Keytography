import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog'

/** Diálogo aberto por estado (um botão comum), como os de confirmação, sem `DialogTrigger`. */
function Controlled({ onCloseAutoFocus }: { onCloseAutoFocus?: (event: Event) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>abrir</button>
      <button>outro</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
          <DialogTitle>título</DialogTitle>
          <DialogDescription>descrição</DialogDescription>
          <button onClick={() => setOpen(false)}>fechar</button>
        </DialogContent>
      </Dialog>
    </>
  )
}

describe('foco ao fechar um diálogo aberto por estado', () => {
  it('volta ao botão que abriu, ao fechar com Esc', async () => {
    render(<Controlled />)
    const opener = screen.getByRole('button', { name: 'abrir' })
    opener.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(opener).not.toHaveFocus()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('volta ao botão que abriu, ao fechar pelo botão do diálogo', async () => {
    render(<Controlled />)
    const opener = screen.getByRole('button', { name: 'abrir' })
    await userEvent.click(opener)
    await userEvent.click(screen.getByRole('button', { name: 'fechar' }))

    expect(opener).toHaveFocus()
  })

  it('quem cancela o foco automático decide para onde ele vai', async () => {
    render(
      <Controlled
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          screen.getByRole('button', { name: 'outro' }).focus()
        }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'abrir' }))
    await userEvent.keyboard('{Escape}')

    expect(screen.getByRole('button', { name: 'outro' })).toHaveFocus()
  })

  it('se a tela já levou o foco a outro elemento, não o tira de lá', async () => {
    function Moves() {
      const [open, setOpen] = useState(false)
      const [moved, setMoved] = useState(false)
      const other = useRef<HTMLButtonElement>(null)
      // Como a navegação: depois de a tela mudar, o foco vai ao conteúdo antes de o diálogo devolvê-lo.
      useEffect(() => {
        if (moved) other.current?.focus()
      }, [moved])
      return (
        <>
          <button onClick={() => setOpen(true)}>abrir</button>
          <button ref={other}>outro</button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogTitle>título</DialogTitle>
              <DialogDescription>descrição</DialogDescription>
              <button
                onClick={() => {
                  setOpen(false)
                  setMoved(true)
                }}
              >
                fechar e ir
              </button>
            </DialogContent>
          </Dialog>
        </>
      )
    }
    render(<Moves />)
    await userEvent.click(screen.getByRole('button', { name: 'abrir' }))
    await userEvent.click(screen.getByRole('button', { name: 'fechar e ir' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'outro' })).toHaveFocus()
  })

  it('se o botão saiu da tela, não tenta focá-lo', async () => {
    function Gone() {
      const [open, setOpen] = useState(false)
      const [shown, setShown] = useState(true)
      return (
        <>
          {shown && <button onClick={() => setOpen(true)}>abrir</button>}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogTitle>título</DialogTitle>
              <DialogDescription>descrição</DialogDescription>
              <button
                onClick={() => {
                  setShown(false)
                  setOpen(false)
                }}
              >
                remover e fechar
              </button>
            </DialogContent>
          </Dialog>
        </>
      )
    }
    render(<Gone />)
    await userEvent.click(screen.getByRole('button', { name: 'abrir' }))
    await userEvent.click(screen.getByRole('button', { name: 'remover e fechar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })
})
