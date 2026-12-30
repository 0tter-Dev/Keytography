import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useDocumentTitle, useRouteTitle } from '@/app/route-title'
import { Wordmark } from '@/components/layout/Brand'
import { useFocusMainOnNavigate } from '@/components/layout/use-focus-main'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'

function ErrorFrame({
  title,
  description,
  action,
}: Record<'title' | 'description', string> & { action: ReactNode }) {
  const mainRef = useRef<HTMLElement>(null)
  // A tela de erro substitui a casca: sem isto, quem chega nela navegando ficaria com o foco no corpo.
  useFocusMainOnNavigate(mainRef)
  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-4 outline-none md:p-8"
    >
      <header className="flex flex-col items-center gap-1 text-center">
        <Wordmark className="text-2xl" />
      </header>
      <Card className="flex flex-col items-start gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </div>
        {action}
      </Card>
    </main>
  )
}

/**
 * Endereço que não existe. Fica fora da área autenticada e é igual com e sem sessão: não revela o
 * que existe atrás do login nem redireciona.
 */
export function NotFoundPage() {
  const { t } = useTranslation()
  useRouteTitle()
  return (
    <ErrorFrame
      title={t('errors.notFound.title')}
      description={t('errors.notFound.description')}
      action={
        <Button asChild>
          <Link to="/">{t('errors.home')}</Link>
        </Button>
      }
    />
  )
}

/**
 * Erro inesperado ao desenhar uma tela. Não mostra mensagem, pilha nem resposta da API (nem o erro
 * é lido). O caminho de volta é um link comum, que recarrega a aplicação: o estado pode estar ruim.
 */
export function RouteErrorPage() {
  const { t } = useTranslation()
  useDocumentTitle('error')
  return (
    <ErrorFrame
      title={t('errors.unexpected.title')}
      description={t('errors.unexpected.description')}
      action={
        <Button asChild>
          <a href="/">{t('errors.home')}</a>
        </Button>
      }
    />
  )
}
