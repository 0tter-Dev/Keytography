import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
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
import { logoutAllSessions } from '@/features/auth/session'
import { useSingleFlight } from '@/lib/use-single-flight'

/** "Sair de todos os dispositivos", com confirmação (inclui o dispositivo atual). */
export function LogoutAllCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const confirm = useSingleFlight(async () => {
    setLeaving(true)
    const result = await logoutAllSessions()
    // Sem confirmação do servidor não se afirma que as outras sessões foram encerradas. O aviso
    // fica até ser fechado: a pessoa precisa saber disso.
    if (result === 'server') {
      toast.success(t('settings.sessions.done'))
    } else {
      toast.warning(t('settings.sessions.unconfirmed'), {
        duration: Infinity,
        closeButton: true,
      })
    }
    navigate('/login', { replace: true })
  })

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('settings.sessions.title')}</CardTitle>
        <CardDescription>{t('settings.sessions.description')}</CardDescription>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="self-start">
            {t('settings.sessions.logoutAll')}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle className="text-lg font-semibold">
            {t('settings.sessions.confirm.title')}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {t('settings.sessions.confirm.description')}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">{t('settings.sessions.confirm.cancel')}</Button>
            </DialogClose>
            <Button variant="destructive" disabled={leaving} onClick={() => void confirm()}>
              {leaving
                ? t('settings.sessions.confirm.leaving')
                : t('settings.sessions.confirm.confirm')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
