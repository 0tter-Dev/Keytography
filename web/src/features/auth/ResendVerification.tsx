import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { useSingleFlight } from '@/lib/use-single-flight'
import { useSubmitFailure } from '@/lib/use-submit-failure'
import { resendVerification, type AuthFailureInfo } from './auth-api'
import { resendVerificationSchema } from './auth-schemas'
import { AuthError } from './AuthError'

/** Espera do botão depois de uma resposta do servidor: só conforto, o limite de verdade é o do servidor. */
export const RESEND_COOLDOWN_SECONDS = 60

type ResendValues = { email: string }

/**
 * "Reenviar e-mail" da verificação (keytography-025). A mensagem de sucesso é sempre a mesma, exista ou não a conta
 * (a API também não revela). O botão fica desabilitado durante o pedido e por 60 s depois de **qualquer resposta do
 * servidor** (`200` ou `429`), não depois de falha de rede ou erro inesperado. A contagem é visual: não é uma região
 * ativa, então o leitor de tela não a anuncia a cada segundo (o aviso de sucesso é o anúncio).
 */
export function ResendVerification() {
  const { t } = useTranslation()
  const { failure, attempt, setFailure } = useSubmitFailure<AuthFailureInfo>()
  const [sent, setSent] = useState(false)
  // A espera é um prazo absoluto (não uma contagem de `setTimeout`): uma aba em segundo plano estrangula os
  // temporizadores e a contagem atrasaria, mas o prazo não.
  const [blockedUntil, setBlockedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  // Enter no campo envia o formulário mesmo com o botão desabilitado: a guarda é uma ref, lida no mesmo instante.
  const blockedUntilRef = useRef(0)
  const schema = useMemo(() => resendVerificationSchema(t), [t])
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResendValues>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (blockedUntil === 0) {
      return
    }
    const timer = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= blockedUntil) {
        clearInterval(timer)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [blockedUntil])

  const remaining = Math.max(0, Math.ceil((blockedUntil - now) / 1000))

  const onSubmit = useSingleFlight(async (values: ResendValues) => {
    if (Date.now() < blockedUntilRef.current) {
      return
    }
    setFailure(null)
    setSent(false)
    const result = await resendVerification(values)
    if (result.ok) {
      setSent(true)
    } else {
      setFailure(result.failure)
    }
    if (result.ok || result.failure.kind === 'rateLimited') {
      blockedUntilRef.current = Date.now() + RESEND_COOLDOWN_SECONDS * 1000
      setBlockedUntil(blockedUntilRef.current)
      setNow(Date.now())
    }
  })

  return (
    <section aria-labelledby="resend-verification-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="resend-verification-title" className="text-sm font-medium">
          {t('auth.resendVerification.title')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('auth.resendVerification.description')}</p>
      </div>

      {failure && <AuthError key={attempt} failure={failure} />}
      {/* Mesmo texto exista ou não a conta: a API também não revela quais e-mails estão cadastrados. */}
      {sent && <Alert variant="success">{t('auth.resendVerification.sent')}</Alert>}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
        <FormField label={t('auth.fields.email')} error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </FormField>
        <Button type="submit" variant="outline" disabled={isSubmitting || remaining > 0}>
          {isSubmitting
            ? t('auth.resendVerification.submitting')
            : t('auth.resendVerification.submit')}
        </Button>
        {remaining > 0 && (
          <p className="text-sm text-muted-foreground">
            {t('auth.resendVerification.wait', { count: remaining })}
          </p>
        )}
      </form>
    </section>
  )
}
