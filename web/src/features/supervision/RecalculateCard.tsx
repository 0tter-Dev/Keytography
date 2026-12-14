import { useMutation, useIsMutating } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useSessionStore } from '@/features/auth/session-store'
import { useSingleFlight } from '@/lib/use-single-flight'
import { recalculateScores, SupervisionError } from './supervision-api'

const RECALCULATE = ['supervision', 'recalculate']

/**
 * Recálculo retroativo de todos os cofres, sempre com confirmação. Nunca é reenviado sozinho, e só
 * um número devolvido pela API conta como sucesso.
 */
export function RecalculateCard() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Vale também depois de sair e voltar à tela com um recálculo ainda em voo.
  const running = useIsMutating({ mutationKey: RECALCULATE }) > 0

  // Os retornos ficam na mutação (e não no `mutate`) para o aviso sair mesmo se a tela for deixada.
  const recalculate = useMutation({
    mutationKey: RECALCULATE,
    mutationFn: async () => {
      const { epoch, accountVersion } = useSessionStore.getState()
      try {
        return await recalculateScores()
      } catch (error) {
        const now = useSessionStore.getState()
        // Sessão encerrada ou conta trocada: o aviso do cliente já explica.
        if (now.epoch !== epoch || now.accountVersion !== accountVersion) {
          return null
        }
        throw error
      }
    },
    gcTime: 0,
    onSuccess: (count) => {
      if (count !== null) {
        toast.success(t('supervision.recalculate.done', { count }))
      }
    },
    onError: (error) => {
      const failure = error instanceof SupervisionError ? error.failure : 'unknown'
      if (failure === 'forbidden' || failure === 'unauthorized') {
        toast.warning(t(`supervision.recalculate.${failure}`))
      } else {
        // Rede, 5xx ou resposta sem o número: pode ter acontecido. O aviso fica até ser fechado.
        toast.warning(t('supervision.recalculate.uncertain'), {
          duration: Infinity,
          closeButton: true,
        })
      }
    },
  })

  const confirm = useSingleFlight(async () => {
    setOpen(false)
    await recalculate.mutateAsync().catch(() => undefined)
  })

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('supervision.recalculate.title')}</CardTitle>
        <CardDescription>{t('supervision.recalculate.description')}</CardDescription>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="self-start" disabled={running}>
            {running ? t('supervision.recalculate.running') : t('supervision.recalculate.action')}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle className="text-lg font-semibold">
            {t('supervision.recalculate.confirm.title')}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {t('supervision.recalculate.confirm.description')}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">{t('supervision.recalculate.confirm.cancel')}</Button>
            </DialogClose>
            <Button onClick={() => void confirm()}>
              {t('supervision.recalculate.confirm.confirm')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
