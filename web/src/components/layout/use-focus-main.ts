import { useEffect, useRef, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/**
 * Leva o foco ao conteúdo principal quando a pessoa troca de tela, para o Tab seguinte começar nele
 * e não na barra lateral. Só age quando:
 *
 * - a tela mudou (o caminho, parâmetros de rota inclusive; só a query string ou o hash não contam);
 * - a navegação não é voltar nem avançar do navegador, nem a primeira carga da página (todas `POP`):
 *   ali o navegador e quem abriu a página já sabem onde estão;
 * - o foco não está já dentro do conteúdo, onde a própria tela o pôs (aviso de erro, campo).
 *
 * O destino é sempre o contêiner do conteúdo, que existe antes e depois de a tela carregar: uma tela
 * que responde tarde nunca recebe o foco de uma navegação que já ficou para trás. Sem rolar a página.
 */
export function useFocusMainOnNavigate(main: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const screen = useRef<string | null>(null)

  useEffect(() => {
    const previous = screen.current
    screen.current = pathname
    if (navigationType === 'POP' || previous === pathname) {
      return
    }
    const element = main.current
    if (!element || element.contains(document.activeElement)) {
      return
    }
    element.focus({ preventScroll: true })
  }, [main, pathname, navigationType])
}
