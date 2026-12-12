import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CheckboxField } from '@/components/ui/checkbox-field'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { FormField, FormHint } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { PasswordStrength } from './PasswordStrength'
import { SecretValue } from './SecretValue'
import { VaultError, type VaultFailure } from './vault-api'
import { captureSessionContext, isUnexplainedUnauthorized } from './vault-feedback'
import { useGeneratePassword } from './vault-queries'
import {
  GENERATOR_DEFAULTS,
  generatorSchema,
  toGeneratorRequest,
  type GeneratorFormValues,
} from './vault-schemas'

type PasswordGeneratorDialogProps = {
  disabled: boolean
  /** Só é chamado pelo clique em "Usar esta senha". */
  onUse: (password: string) => void
}

/**
 * Gerador de senha do formulário de entrada. O corpo vive no conteúdo do diálogo, que o Radix
 * desmonta ao fechar: parâmetros e senha gerada não sobrevivem, feche ele por onde fechar.
 */
export function PasswordGeneratorDialog({ disabled, onUse }: PasswordGeneratorDialogProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          {t('vault.generator.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto">
        <GeneratorBody
          onUse={(password) => {
            onUse(password)
            setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function GeneratorBody({ onUse }: { onUse: (password: string) => void }) {
  const { t } = useTranslation()
  const schema = useMemo(() => generatorSchema(t), [t])
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<GeneratorFormValues>({
    resolver: zodResolver(schema),
    defaultValues: GENERATOR_DEFAULTS,
  })
  const generation = useGeneratePassword()
  const { reset } = generation
  const [failure, setFailure] = useState<VaultFailure | null>(null)
  const generated = generation.data
  // Trava síncrona: o `isPending` só muda na renderização seguinte ao envio.
  const running = useRef(false)

  // ADR-0007: a resposta é o próprio segredo; ao fechar o modal a mutação é redefinida.
  useEffect(() => reset, [reset])

  async function generate(values: GeneratorFormValues) {
    const startedIn = captureSessionContext()
    try {
      await generation.mutateAsync(toGeneratorRequest(values))
    } catch (error) {
      const cause = error instanceof VaultError ? error : new VaultError('unknown')
      const fields = (['length', 'minimumScore'] as const).filter(
        (field) => cause.failure === 'validation' && cause.fieldErrors[field],
      )
      // Os erros de campo do servidor viram as mensagens da interface, junto aos campos.
      for (const field of fields) {
        setError(field, { message: t(`vault.generator.validation.${field}`) })
      }
      const explained =
        cause.failure === 'unauthorized' && !isUnexplainedUnauthorized(cause, startedIn)
      setFailure(fields.length > 0 || explained ? null : cause.failure)
    } finally {
      running.current = false
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    // Este formulário é filho do formulário da entrada na árvore do React: o envio não pode subir.
    event.preventDefault()
    event.stopPropagation()
    if (running.current) {
      return
    }
    running.current = true
    // Pedir outra geração descarta a anterior, mesmo que a nova falhe.
    reset()
    setFailure(null)
    void handleSubmit(generate, () => {
      running.current = false
    })(event)
  }

  return (
    <>
      <DialogTitle className="text-lg font-semibold">{t('vault.generator.title')}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">
        {t('vault.generator.description')}
      </DialogDescription>

      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <div className="grid grid-cols-2 items-start gap-3">
          <FormField label={t('vault.generator.fields.length')} error={errors.length?.message}>
            <Input inputMode="numeric" autoComplete="off" {...register('length')} />
          </FormField>
          <FormField
            label={t('vault.generator.fields.minimumScore')}
            error={errors.minimumScore?.message}
          >
            <Input inputMode="numeric" autoComplete="off" {...register('minimumScore')} />
          </FormField>
        </div>
        <FormHint>{t('vault.generator.minimumScoreHint')}</FormHint>
        <CheckboxField
          label={t('vault.generator.fields.symbols')}
          {...register('includeSymbols')}
        />
        <CheckboxField
          label={t('vault.generator.fields.excludeAmbiguous')}
          {...register('excludeAmbiguousCharacters')}
        />

        {failure && (
          <Alert variant="destructive">
            {failure === 'unprocessable'
              ? t('vault.generator.errors.unreachableScore')
              : failure === 'unauthorized'
                ? t('vault.errors.unauthorized')
                : t('vault.generator.errors.generic')}
          </Alert>
        )}

        <Button type="submit" variant="outline" disabled={generation.isPending}>
          {generation.isPending
            ? t('vault.generator.generating')
            : generated
              ? t('vault.generator.generateAgain')
              : t('vault.generator.generate')}
        </Button>
      </form>

      {generated && (
        <div className="flex flex-col gap-3">
          {/* A chave por geração faz cada senha nova começar oculta. */}
          <SecretValue
            key={generation.submittedAt}
            label={t('vault.generator.result')}
            value={generated.password}
          />
          <PasswordStrength score={generated.score} detail={generated.scoreDetail} />
          <p className="text-xs text-muted-foreground">{t('vault.generator.reuseNote')}</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {t('vault.generator.cancel')}
          </Button>
        </DialogClose>
        {generated && (
          <Button type="button" onClick={() => onUse(generated.password)}>
            {t('vault.generator.use')}
          </Button>
        )}
      </div>
    </>
  )
}
