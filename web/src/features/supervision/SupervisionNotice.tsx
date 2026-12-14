import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'

/** Tela inteira para o que a supervisão não pode mostrar, com o caminho de volta. */
export function SupervisionNotice({
  kind,
}: {
  kind: 'invalidId' | 'userNotFound' | 'entryNotFound' | 'forbidden'
}) {
  const { t } = useTranslation()

  return (
    <Card className="flex max-w-xl flex-col gap-3">
      <h1 className="text-lg font-semibold tracking-tight">
        {t(`supervision.notice.${kind}.title`)}
      </h1>
      <CardDescription>{t(`supervision.notice.${kind}.description`)}</CardDescription>
      <Button asChild variant="outline" className="self-start">
        <Link to="/supervision">{t('supervision.back')}</Link>
      </Button>
    </Card>
  )
}
