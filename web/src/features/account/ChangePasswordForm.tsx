import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ErrorAlert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { retryAfterMinutes } from '@/lib/retry-after'
import { useSingleFlight } from '@/lib/use-single-flight'
import { useSubmitFailure } from '@/lib/use-submit-failure'
import { changePassword, type PasswordChangeFailureInfo } from './account-api'
import { changePasswordSchema } from './account-schemas'

type Values = { currentPassword: string; newPassword: string; confirmPassword: string }

const EMPTY: Values = { currentPassword: '', newPassword: '', confirmPassword: '' }

export function ChangePasswordForm() {
  const { t } = useTranslation()
  const { failure, attempt, setFailure } = useSubmitFailure<PasswordChangeFailureInfo>()
  const schema = useMemo(() => changePasswordSchema(t), [t])
  const failureMessage = (info: PasswordChangeFailureInfo) => {
    if (info.kind !== 'rateLimited') {
      return t(`settings.password.errors.${info.kind}`)
    }
    const minutes = retryAfterMinutes(info.retryAfterSeconds)
    return minutes === undefined
      ? t('settings.password.errors.rateLimited')
      : t('settings.password.errors.rateLimitedWait', { count: minutes })
  }
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: EMPTY })

  const onSubmit = useSingleFlight(async ({ currentPassword, newPassword }: Values) => {
    setFailure(null)
    const result = await changePassword({ currentPassword, newPassword })
    if (result.ok) {
      reset(EMPTY)
      toast.success(t('settings.password.success'))
    } else if (result.failure.kind === 'wrongCurrent') {
      setError('currentPassword', { message: t('settings.password.errors.wrongCurrent') })
    } else {
      setFailure(result.failure)
    }
  })

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('settings.password.title')}</CardTitle>
        <CardDescription>{t('settings.password.description')}</CardDescription>
      </div>

      {failure && <ErrorAlert key={attempt}>{failureMessage(failure)}</ErrorAlert>}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <FormField label={t('settings.password.current')} error={errors.currentPassword?.message}>
          <Input type="password" autoComplete="current-password" {...register('currentPassword')} />
        </FormField>
        <FormField label={t('settings.password.new')} error={errors.newPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('newPassword')} />
        </FormField>
        <FormField label={t('settings.password.confirm')} error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </FormField>
        <Button type="submit" className="self-start" disabled={isSubmitting}>
          {isSubmitting ? t('settings.password.submitting') : t('settings.password.submit')}
        </Button>
      </form>
    </Card>
  )
}
