import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useSingleFlight } from '@/lib/use-single-flight'
import { VaultError, type EntryInput, type VaultFailure } from './vault-api'
import { captureSessionContext, isUnexplainedUnauthorized } from './vault-feedback'
import { toEntryInput, type EntryFormValues } from './vault-schemas'

type Save = { mutateAsync: (input: EntryInput) => Promise<{ id: string }> }

/**
 * Envio do formulário de entrada (criar ou editar): um envio por vez, falha mantida na tela (os
 * dados continuam no formulário) e, no sucesso, vai ao detalhe. Um `unauthorized` que o cliente já
 * explica (sessão encerrada, conta trocada) não mostra erro; os demais dizem que nada foi feito.
 */
export function useEntrySubmit(save: Save) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [failure, setFailure] = useState<VaultFailure | null>(null)
  const [titleError, setTitleError] = useState<string | undefined>()

  const submit = useSingleFlight(async (values: EntryFormValues) => {
    setFailure(null)
    setTitleError(undefined)
    const startedIn = captureSessionContext()
    try {
      const { id } = await save.mutateAsync(toEntryInput(values))
      navigate(`/vault/${id}`)
    } catch (error) {
      const cause = error instanceof VaultError ? error : new VaultError('unknown')
      if (cause.failure === 'validation' && cause.fieldErrors.title) {
        setTitleError(t('vault.form.validation.titleRequired'))
      }
      setFailure(
        cause.failure === 'unauthorized' && !isUnexplainedUnauthorized(cause, startedIn)
          ? null
          : cause.failure,
      )
    }
  })

  return { submit, failure, titleError }
}
