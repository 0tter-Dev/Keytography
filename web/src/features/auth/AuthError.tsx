import { useTranslation } from 'react-i18next'
import { ErrorAlert } from '@/components/ui/alert'
import { retryAfterMinutes } from '@/lib/retry-after'
import type { AuthFailureInfo } from './auth-api'

/** Mensagem de falha de autenticação, traduzida a partir do tipo da falha. */
export function AuthError({ failure }: { failure: AuthFailureInfo }) {
  const { t } = useTranslation()
  if (failure.kind === 'rateLimited') {
    const minutes = retryAfterMinutes(failure.retryAfterSeconds)
    return (
      <ErrorAlert>
        {minutes === undefined
          ? t('auth.errors.rateLimited')
          : t('auth.errors.rateLimitedWait', { count: minutes })}
      </ErrorAlert>
    )
  }
  return <ErrorAlert>{t(`auth.errors.${failure.kind}`)}</ErrorAlert>
}
