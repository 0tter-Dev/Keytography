import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'

type SkipLinkProps = {
  /** O contêiner do conteúdo principal (focável só por programa). */
  target: RefObject<HTMLElement | null>
  /** O mesmo `id` do contêiner: com ele o link ainda funciona se o script falhar. */
  targetId: string
}

/**
 * "Pular para o conteúdo": o primeiro item alcançável da área autenticada. Fica fora da vista até
 * receber o foco; ao ser acionado, leva o foco ao conteúdo principal, sem passar pela navegação (não
 * muda o endereço nem cria uma entrada no histórico).
 */
export function SkipLink({ target, targetId }: SkipLinkProps) {
  const { t } = useTranslation()

  return (
    <a
      href={`#${targetId}`}
      onClick={(event) => {
        event.preventDefault()
        target.current?.focus()
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
    >
      {t('nav.skipToContent')}
    </a>
  )
}
