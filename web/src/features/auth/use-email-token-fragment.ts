import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { TOKEN_FRAGMENT_PREFIX, tokenFromFragment } from './email-token-link'

/**
 * Lê o token do fragmento do endereço (`#token=…`, o link do e-mail) e o entrega a `onToken`; em seguida
 * **remove o fragmento do endereço pelo roteador** (`navigate` com `replace`, nunca `history.replaceState` direto,
 * que apagaria o `idx` e a `key` do `history.state` do roteador), então o token sai do endereço e do histórico
 * (keytography-025, ADR-0011).
 *
 * Nunca confirma nada: só devolve o valor para a tela preencher o campo. Um fragmento que começa com `#token=` mas
 * não tem o formato esperado é removido sem preencher nada; qualquer outro fragmento fica como está. O token não
 * vai para armazenamento, título, console nem requisição.
 *
 * `onToken` precisa ser estável (`useCallback`), porque entra nas dependências do efeito.
 */
export function useEmailTokenFragment(onToken: (token: string) => void) {
  const { hash } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!hash.startsWith(TOKEN_FRAGMENT_PREFIX)) {
      return
    }
    const token = tokenFromFragment(hash)
    if (token !== null) {
      onToken(token)
    }
    void navigate({ hash: '' }, { replace: true })
  }, [hash, navigate, onToken])
}
