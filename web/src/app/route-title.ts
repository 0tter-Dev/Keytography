import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useMatches } from 'react-router'
import type ptBR from '@/i18n/locales/pt-BR.json'

/** Chave de `titles.*` em `pt-BR.json`: o título da aba de cada tela. */
export type TitleKey = keyof (typeof ptBR)['titles']

/** O que cada rota declara em `handle`: só uma chave fixa, nunca um dado da entrada ou da conta. */
export type RouteHandle = { title: TitleKey }

/** Declara o título de aba de uma rota (genérico: não leva título de entrada, login nem identificador). */
export const titled = (title: TitleKey): { handle: RouteHandle } => ({ handle: { title } })

/** Título da aba, por exemplo "Cofre · Keytography". */
export function useDocumentTitle(key: TitleKey | undefined) {
  const { t } = useTranslation()
  const title = key ? `${t(`titles.${key}`)} · ${t('app.name')}` : t('app.name')
  useEffect(() => {
    document.title = title
  }, [title])
}

/** Aplica o título da rota mais interna que declara um (`handle.title`). */
export function useRouteTitle() {
  const matches = useMatches()
  const key = [...matches]
    .reverse()
    .map((match) => (match.handle as Partial<RouteHandle> | undefined)?.title)
    .find((title) => title !== undefined)
  useDocumentTitle(key)
}
