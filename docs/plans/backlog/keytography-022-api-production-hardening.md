---
id: keytography-022
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: high
sequence: 23
depends_on: []
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
decision_records: []
validation:
  - "dotnet test (testes novos de configuração de produção, proxy, cabeçalhos e cookie; governança documental)"
  - "verificação manual: a API em Production recusa subir com cada configuração insegura e, com a configuração válida, responde com os cabeçalhos e o cookie esperados"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/decisions/README.md
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Endurecimento da API para produção

## Objective

Fazer a API recusar-se a subir em `Production` com uma configuração insegura ou de desenvolvimento, e passar a se comportar corretamente atrás de um proxy HTTPS (endereço do cliente, esquema, cookie `Secure`, cabeçalhos de segurança, cache), como base das demais entregas da etapa Produção.

## Context

Primeiro plano da etapa **Produção** do [ROADMAP](../../ROADMAP.md) (decidida em 2026-12-30; ordem 022 a 027). Hoje a API foi pensada para desenvolvimento: `Jwt:Key` e `Recovery:PrivateKeyPem` só são checados quanto à **presença** (sem tamanho mínimo), `Cors:AllowedOrigins` tem como padrão as origens do Vite em `localhost`, `AllowedHosts` é `*`, a string de conexão tem padrão relativo (`Data Source=keytography.db`), não há tratamento de `X-Forwarded-*`, HSTS, cabeçalhos de segurança nem `Cache-Control` nas respostas que carregam tokens e senhas, e o cookie de refresh só é `Secure` se a requisição chega em HTTPS ou se `Sessions:ForceSecureCookie` estiver ligado. O cookie `SameSite=Strict` com `Path=/auth` obriga web e API a ficarem no **mesmo site** (subdomínios do mesmo domínio registrável).

Decidido no planejamento (2026-12-30): hospedagem em VPS com Docker Compose e proxy com HTTPS automático (plano 026); web em `app.<domínio>` e API em `api.<domínio>`, não em caminhos do mesmo host, porque a rota `/vault` da interface colide com a da API. Esses fatos serão registrados em um ADR (`ADR-0009`, topologia e configuração de produção), escrito neste mesmo PR com a aprovação do usuário dada no planejamento.

Toca autenticação (cookie de sessão), segredos e rede: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Validação de configuração em `Production`** (falha ao subir, com mensagem que nomeia a chave e **nunca** imprime valores): `Jwt:Key` com pelo menos 32 bytes; `Recovery:PrivateKeyPem` válida; `ConnectionStrings:Keytography` explícita (sem o padrão relativo); `Cors:AllowedOrigins` explícita, só origens absolutas `https`, sem curinga nem caminho; `AllowedHosts` diferente de `*`; e a topologia do proxy declarada (abaixo). Em `Development` e nos testes nada muda.
- **Proxy confiável:** `ForwardedHeaders` (`X-Forwarded-For`/`-Proto`) honrados **só** de proxies declarados em `Proxy:KnownNetworks` (CIDR). Em `Production` é obrigatório declarar `Proxy:KnownNetworks` ou `Proxy:Direct=true` (API exposta sem proxy, cabeçalhos ignorados); sem isso a API não sobe. O endereço do cliente que o 023 usará vem daqui.
- **Cookie de refresh sempre `Secure` em `Production`**, independentemente do esquema visto pela requisição; `Sessions:ForceSecureCookie` continua valendo fora de `Production`.
- **HSTS** em respostas HTTPS de `Production` (`max-age` configurável; sem `includeSubDomains` nem `preload` por padrão). O redirecionamento HTTP para HTTPS fica no proxy (026).
- **Cabeçalhos nas respostas da API:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` e `Cache-Control: no-store` nas respostas de `/auth/*`, `/vault/*` e `/passwords/*` (carregam tokens e senhas).
- **Erros inesperados em `Production`** respondem `500` genérico (sem mensagem, pilha, nem trecho da configuração) e são registrados no log.
- `ADR-0009`, índice de ADRs e seção da capability sobre configuração e topologia de produção.
- Testes novos com a prova por mutação registrada na `Verification Matrix`.

## Out Of Scope

- Limite de tentativas (023), envio de e-mail (024 e 025), contêineres, proxy e certificados (026), backup (027).
- Cabeçalhos e CSP da interface web (servida pelo proxy, 026).
- Rotação de `Jwt:Key` ou da chave de recuperação, cofre de segredos externo, mTLS.
- Mudar o modelo de sessão, o CORS em desenvolvimento ou o contrato público da API.

## Approval

## Acceptance Criteria

- Em `Production`, cada configuração insegura da lista do `Scope` (uma por vez: `Jwt:Key` ausente ou curta, chave de recuperação inválida, string de conexão padrão, `Cors:AllowedOrigins` ausente, com `http`, com curinga ou com caminho, `AllowedHosts` `*`, topologia do proxy não declarada) faz a API falhar ao subir, com mensagem que nomeia a chave e não contém o valor.
- Com a configuração válida em `Production`, `GET /health` responde `200` e `Set-Cookie` do refresh traz `Secure`, `HttpOnly`, `SameSite=Strict` e `Path=/auth`, mesmo numa requisição `http` simples.
- `X-Forwarded-For` e `X-Forwarded-Proto` enviados por um cliente fora de `Proxy:KnownNetworks` não alteram o endereço do cliente nem o esquema; enviados por um proxy declarado, alteram.
- Respostas de `/auth/*`, `/vault/*` e `/passwords/*` trazem `Cache-Control: no-store`; toda resposta traz os cabeçalhos de segurança listados; HSTS aparece só em respostas HTTPS de `Production`.
- Uma exceção não tratada em `Production` responde `500` sem mensagem nem pilha no corpo.
- Em `Development` e nos 194 testes atuais nada muda de comportamento.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts` permanecem sem alteração.
- O `README.md` da raiz reflete o estado real (seção de produção e configuração obrigatória).
- O CI permanece verde.

## Validation

- `dotnet test` (testes novos e governança documental); `npm test`, `lint` e `build` em `web/` para confirmar que nada mudou.
- Verificação manual: subir a API com `ASPNETCORE_ENVIRONMENT=Production` e banco descartável, uma configuração insegura de cada vez, e depois com a válida (cabeçalhos e cookie com `curl`); o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Nunca em produção com padrão de desenvolvimento:** nenhuma das configurações inseguras listadas deixa a API subir em `Production`; a falha acontece no início, não na primeira requisição.
2. **Segredo nunca no erro nem no log:** a mensagem de falha de configuração nomeia a chave, jamais o valor (nem prefixo, nem tamanho exato além do mínimo exigido).
3. **Cookie de sessão sempre `Secure` em `Production`:** não depende do esquema da requisição nem de uma chave que alguém esqueça de ligar.
4. **Cabeçalhos de proxy só de quem é declarado:** um cliente da internet não consegue forjar o próprio endereço nem o esquema por `X-Forwarded-*`.
5. **Resposta com segredo nunca é cacheável:** tokens, senhas e dados do cofre nunca ficam em cache de navegador ou de proxy.
6. **Erro não vaza:** o corpo de um erro inesperado nunca traz mensagem, pilha, string de conexão ou configuração.
7. **Desenvolvimento intacto:** o fluxo local (`dotnet run`, `user-secrets`, Vite em `localhost`) continua funcionando sem configuração nova.

Modos de falha:

- **Topologia do proxy errada ou omitida:** sem a declaração obrigatória, todos os clientes passariam a ter o endereço do proxy (e o 023 limitaria todo mundo junto). Por isso a API não sobe sem declarar `Proxy:KnownNetworks` ou `Proxy:Direct`.
- **Cabeçalho forjado:** `X-Forwarded-For` com vários valores, valor malformado ou vindo de fora da rede declarada é ignorado sem erro.
- **Origem com barra final, maiúsculas ou porta:** normalizada pela mesma regra do CSRF de `refresh`/`logout` (`AllowedOrigins`), nunca aceita pela metade.
- **Variável de ambiente em lista** (`Cors__AllowedOrigins__0`, `Proxy__KnownNetworks__0`): lida como lista; item vazio é erro, não "sem restrição".
- **HSTS de uma requisição HTTP:** não é emitido (o navegador o ignoraria, e emitir pode confundir um teste); `preload` e `includeSubDomains` ficam desligados por padrão por serem difíceis de desfazer.
- **Falha ao validar por exceção do próprio validador:** conta como falha de configuração (a API não sobe), nunca como "validado".
- **Reinício:** a validação roda a cada subida; nada fica em cache entre execuções.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Sem rotação de `Jwt:Key` nem da chave de recuperação: trocar a primeira derruba as sessões; trocar a segunda exige reprocessar as cópias de recuperação (fora do escopo, ver ADR-0001).
- A validação é de formato e de presença: não prova que o segredo é forte além do tamanho mínimo, nem que a chave de recuperação é a que cifrou o cofre existente.
- A API não verifica se o proxy realmente termina o TLS; confia na declaração de `Proxy:KnownNetworks`.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| 1 e 2: configuração insegura recusada, sem valor na mensagem | teste de inicialização em `Production`, um caso por chave (e a mensagem não contém o valor) | remover cada regra, uma por vez: o caso correspondente passa a subir e falha |
| 3: cookie `Secure` | teste de login em `Production` por `http` simples | remover a regra: cookie sem `Secure`, falha |
| 4: proxy declarado | teste com cliente fora e dentro da rede declarada | confiar em qualquer origem: o caso "fora da rede" falha |
| 5: `no-store` | teste nas três famílias de rota | remover o cabeçalho de uma família: falha |
| 6: erro genérico | teste com rota que lança exceção em `Production` | devolver a mensagem: falha |
| Cabeçalhos de segurança e HSTS | teste por resposta HTTPS e HTTP | remover cada cabeçalho: falha |
| 7 e testes atuais | os 194 testes existentes | qualquer regressão em `Development` falha |
| Verificação manual | roteiro no `Outcome` | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: cookie sempre `Secure` em produção, proxy confiável e configuração obrigatória.
- `docs/decisions/` e `docs/decisions/README.md`: `ADR-0009` (topologia e configuração de produção) e entrada no índice.
- `README.md` (raiz): seção de configuração para produção; Quick Start e Stack: constatação deliberada de que não mudam em desenvolvimento.
- `docs/guides/running-locally.md`: como rodar a API em `Production` localmente para conferir a validação.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
