import { zodResolver } from '@hookform/resolvers/zod'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { RecalculateCard } from './RecalculateCard'
import { isId } from './user-id'

const lookupSchema = (t: TFunction) =>
  z.object({
    userId: z.string().trim().refine(isId, t('supervision.lookup.invalid')),
  })

type Lookup = z.infer<ReturnType<typeof lookupSchema>>

/** Entrada da supervisão: escolher um cofre pelo ID da conta e a manutenção das avaliações. */
export function SupervisionPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const schema = useMemo(() => lookupSchema(t), [t])
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Lookup>({ resolver: zodResolver(schema), defaultValues: { userId: '' } })

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">{t('supervision.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('supervision.description')}</p>
      </div>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('supervision.lookup.title')}</CardTitle>
          <CardDescription>{t('supervision.lookup.hint')}</CardDescription>
        </div>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={handleSubmit(({ userId }) => navigate(`/supervision/${userId.toLowerCase()}`))}
        >
          <FormField label={t('supervision.lookup.label')} error={errors.userId?.message}>
            <Input {...register('userId')} autoComplete="off" spellCheck={false} />
          </FormField>
          <Button type="submit" className="self-start">
            {t('supervision.lookup.submit')}
          </Button>
        </form>
      </Card>

      <RecalculateCard />
    </div>
  )
}
