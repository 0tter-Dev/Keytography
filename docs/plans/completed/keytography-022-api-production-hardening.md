---
id: keytography-022
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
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

- **Validação de configuração em `Production`** (falha ao subir, com mensagem que nomeia a chave e **nunca** imprime valores): `Jwt:Key` com pelo menos 32 bytes (UTF-8); `Recovery:PrivateKeyPem` com **parte privada** e RSA de **pelo menos 2048 bits** (a validação só lê a chave do `IRecoveryKeyProvider`; `RecoveryKeyProvider` e a criptografia não mudam); `ConnectionStrings:Keytography` com `Data Source` em **caminho absoluto** (o `appsettings.json` já traz o padrão relativo `keytography.db`, então "explícita" não se detecta pela ausência); `Cors:AllowedOrigins` explícita, só origens absolutas `https`, sem curinga nem caminho; `AllowedHosts` diferente de `*`; e a topologia do proxy declarada (abaixo). Em `Development` e nos testes nada muda.
- **Proxy confiável:** `ForwardedHeaders` (`X-Forwarded-For`/`-Proto`) honrados **só** de proxies declarados em `Proxy:KnownNetworks` (CIDR). Em `Production` é obrigatório declarar `Proxy:KnownNetworks` ou `Proxy:Direct=true` (API exposta sem proxy, cabeçalhos ignorados); sem isso a API não sobe. O endereço do cliente que o 023 usará vem daqui.
- **Cookie de refresh sempre `Secure` em `Production`**, independentemente do esquema visto pela requisição; `Sessions:ForceSecureCookie` continua valendo fora de `Production`.
- **HSTS** em respostas HTTPS de `Production` (`max-age` configurável; sem `includeSubDomains` nem `preload` por padrão). O redirecionamento HTTP para HTTPS fica no proxy (026).
- **Cabeçalhos nas respostas da API, em **todos** os ambientes (para serem testáveis):** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` e `Cache-Control: no-store` nas respostas de `/auth/*`, `/vault/*` (inclui `/vault/password-evaluation/recalculate`) e `/passwords/*` (carregam tokens e senhas).
- **Erros inesperados em `Production`** respondem `500` genérico (sem mensagem, pilha, nem trecho da configuração) por um **tratador de exceção explícito** (hoje não existe; sem ele o servidor de teste relança a exceção em vez de responder `500`), e são registrados no log.
- **O que vale só em `Production`:** a validação, o cookie `Secure` forçado, o HSTS e o `500` genérico. Cabeçalhos de segurança e `no-store` valem em todos os ambientes.
- `ADR-0009`, índice de ADRs e seção da capability sobre configuração e topologia de produção.
- Testes novos com a prova por mutação registrada na `Verification Matrix`.

## Out Of Scope

- Limite de tentativas (023), envio de e-mail (024 e 025), contêineres, proxy e certificados (026), backup (027).
- Cabeçalhos e CSP da interface web (servida pelo proxy, 026).
- Rotação de `Jwt:Key` ou da chave de recuperação, cofre de segredos externo, mTLS.
- Mudar o modelo de sessão, o CORS em desenvolvimento ou o contrato público da API.

## Approval

Aprovado pelo usuário em 2026-12-31, depois da revisão do plano contra o código atual: "Concordo com os ajustes e as recomendações, então pode prosseguir para definirmos isso em um PR documental". Os ajustes aprovados: string de conexão validada por caminho absoluto; chave de recuperação com parte privada e pelo menos 2048 bits (só leitura, sem mudar o provedor da chave); tratador de exceção explícito para o `500` genérico; teste de HSTS com host que não seja `localhost`; cabeçalhos de segurança e `no-store` em todos os ambientes e o resto só em `Production`; o health check do `026` precisa enviar o `Host` real; e `026` passa a depender também do `024`. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização da capability de `authorized_capabilities`; o texto final dessas seções e os detalhes de `Implementation Clarifications` são revisados pelo usuário no PR que ativa o plano. Esta mudança toca autenticação (cookie de sessão) e segredos: a aprovação humana explícita exigida pelo `AGENTS.md` é a deste registro.

## Acceptance Criteria

- Em `Production`, cada configuração insegura da lista do `Scope` (uma por vez: `Jwt:Key` ausente ou com menos de 32 bytes, chave de recuperação inválida, só com a parte pública ou com menos de 2048 bits, string de conexão com caminho relativo, `Cors:AllowedOrigins` ausente, com `http`, com curinga ou com caminho, `AllowedHosts` `*`, topologia do proxy não declarada) faz a API falhar ao subir, com mensagem que nomeia a chave e não contém o valor.
- Com a configuração válida em `Production`, `GET /health` responde `200` e `Set-Cookie` do refresh traz `Secure`, `HttpOnly`, `SameSite=Strict` e `Path=/auth`, mesmo numa requisição `http` simples.
- `X-Forwarded-For` e `X-Forwarded-Proto` enviados por um cliente fora de `Proxy:KnownNetworks` não alteram o endereço do cliente nem o esquema; enviados por um proxy declarado, alteram.
- Respostas de `/auth/*`, `/vault/*` e `/passwords/*` trazem `Cache-Control: no-store`; toda resposta, em qualquer ambiente, traz os cabeçalhos de segurança listados; HSTS aparece só em respostas HTTPS de `Production` (num host que não seja `localhost`).
- Uma exceção não tratada em `Production` responde `500` sem mensagem nem pilha no corpo.
- Em `Development` e nos 194 testes atuais nenhum comportamento funcional muda (só entram os cabeçalhos de segurança e `no-store`).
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
- **Chave de recuperação só com a parte pública, ou RSA curta:** `ImportFromPem` aceita as duas e o erro só apareceria ao recuperar um cofre; a validação de produção as recusa ao subir.
- **`AllowedHosts` restrito e o health check do `026`:** uma chamada a `localhost` receberia `400`; o health check do contêiner precisa enviar o `Host` real (registrado no `026`).
- **HSTS em `localhost`:** o middleware o ignora por padrão em `localhost`, `127.0.0.1` e `[::1]`; o teste usa outro host para não dar falso negativo.
- **Falha ao validar por exceção do próprio validador:** conta como falha de configuração (a API não sobe), nunca como "validado".
- **Reinício:** a validação roda a cada subida; nada fica em cache entre execuções.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Sem rotação de `Jwt:Key` nem da chave de recuperação: trocar a primeira derruba as sessões; trocar a segunda exige reprocessar as cópias de recuperação (fora do escopo, ver ADR-0001).
- A validação é de formato e de presença: não prova que o segredo é forte além do tamanho mínimo, nem que a chave de recuperação é a que cifrou o cofre existente.
- A API não verifica se o proxy realmente termina o TLS; confia na declaração de `Proxy:KnownNetworks`.

## Implementation Clarifications

- Ordem do pipeline: cabeçalhos de proxy primeiro, depois tratador de exceção, HSTS, CORS, autenticação. O filtro de hosts (`AllowedHosts`) do framework roda antes de tudo.
- No .NET 10 a propriedade é `ForwardedHeadersOptions.KnownIPNetworks` (com `System.Net.IPNetwork`), conferida na documentação e na compilação; as chaves de configuração do projeto (`Proxy:KnownNetworks`, `Proxy:Direct`) não dependem disso. A lista `KnownProxies` padrão (loopback) é descartada para que só valha o que foi declarado.
- **Achado da implementação (dentro do invariante 4):** o framework trata uma conexão **sem endereço remoto** (socket Unix, servidor de teste) como confiável e honra `X-Forwarded-*`. Um middleware (`UseTrustedForwardedHeaders`) descarta esses cabeçalhos nesse caso, para a garantia valer qualquer que seja o transporte. Uma rede `/0` em `Proxy:KnownNetworks` é recusada por confiar na internet inteira.
- A validação de `Recovery:PrivateKeyPem` lê o PEM por conta própria (em vez de ler o `IRecoveryKeyProvider`) para nomear a chave sem repetir a mensagem da exceção; `RecoveryKeyProvider` e a criptografia não mudam.
- `Hsts:MaxAgeDays` (padrão 30, de 1 a 730 em `Production`) é a única chave nova além de `Proxy:*`; HSTS sem `includeSubDomains` nem `preload`.
- Os testes observam o endereço e o esquema depois do proxy por um evento do `JwtBearer` (a autenticação roda em toda requisição) e informam o endereço remoto por um `IStartupFilter` de teste.
- A validação de `Production` roda no início de `Program.cs`, depois de `Build()` (com a configuração de teste já mesclada), pelo mesmo caminho do `fail-fast` atual de `Jwt:Key`.
- Os testes de `Production` usam `WebApplicationFactory` com o ambiente `Production` e configuração válida mínima; o caso do `500` injeta uma rota que lança exceção só no teste.
- `LoggingEmailSender` continua gravando o token no log em `Information`: a recusa disso em `Production` é do `024`, e por isso o `026` passa a depender do `024`.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| 1 e 2: configuração insegura recusada, sem valor na mensagem | `ProductionHardeningTests`: 21 casos de inicialização em `Production` (chave ausente, curta, só pública, RSA curta, conexão relativa, CORS ausente, `http`, curinga, caminho, item vazio, `AllowedHosts`, proxy não declarado, os dois, `/0`, CIDR inválido, HSTS fora do intervalo), todos conferindo que a mensagem nomeia a chave e não contém o valor | removidas, uma por vez, as regras de `Jwt:Key`, chave de recuperação (regra inteira, parte privada, tamanho), conexão (regra, caminho absoluto), CORS (regra, `https`, sem caminho), `AllowedHosts`, proxy (regra, não declarado, os dois, `/0`) e HSTS: cada remoção derrubou o caso correspondente. A checagem explícita de `*` em CORS sobreviveu por ser redundante (`Uri.TryCreate` já a recusa) e foi removida |
| 3: cookie `Secure` | login em `Production` por `http` simples com `ForceSecureCookie=false`, e o cookie que apaga a sessão no logout; em `Development` o cookie segue sem `Secure` | trocar a regra de `Production` por "não faz nada": falha |
| 4: proxy declarado | cliente dentro da rede (endereço e esquema mudam), fora dela, loopback não declarado, sem endereço remoto, `Proxy:Direct` e cadeia malformada | não adicionar as redes declaradas, não descartar o loopback padrão e tirar o descarte para conexão sem endereço: cada um falha |
| 5: `no-store` | `/auth/me`, `/auth/login`, `/vault/entries`, `/vault/password-evaluation/recalculate` e `/passwords/generate`; `/health` não recebe | trocar o prefixo de cada família, e remover o cabeçalho: falha |
| 6: erro genérico | rota que lança exceção em `Production` (registro com envio de e-mail que lança): `500`, corpo sem mensagem, pilha nem `Data Source`, exceção registrada no log | devolver a exceção no corpo, ou tirar o tratador: falha |
| Cabeçalhos de segurança | `/health`, `/auth/me` e uma rota inexistente, em `Development` e `Production` | remover cada um dos três cabeçalhos: falha |
| HSTS | `https` num host que não seja `localhost` em `Production` (com `max-age` padrão e configurado, sem `includeSubDomains` nem `preload`); ausente em `http` e em `Development` | remover o middleware, ligar `includeSubDomains` ou `preload`, ignorar `Hsts:MaxAgeDays`: falha |
| 7 e testes atuais | os 194 testes existentes, mais 47 novos: 241 aprovados, 0 falhas | qualquer regressão em `Development` falha |
| Verificação manual | roteiro e resultado no `Outcome` (a API em `Production` com banco descartável: 10 configurações inseguras recusadas e a válida respondendo com cabeçalhos, HSTS e cookie `Secure`) | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: cookie sempre `Secure` em produção, proxy confiável e configuração obrigatória.
- `docs/decisions/` e `docs/decisions/README.md`: `ADR-0009` (topologia e configuração de produção) e entrada no índice.
- `README.md` (raiz): seção de configuração para produção; Quick Start e Stack: constatação deliberada de que não mudam em desenvolvimento.
- `docs/guides/running-locally.md`: como rodar a API em `Production` localmente para conferir a validação.
- `docs/ROADMAP.md`: link do plano na pasta `review/`. `docs/STATUS.md`: constatação deliberada de que não muda nesta entrega (o marco entra no fechamento do plano).

## Outcome

Entregue em 2026-12-31 pelo [PR #66](https://github.com/0tter-Dev/Keytography/pull/66), aprovado e mergeado pelo usuário na `main` com squash (`544d9fe`). Commit da branch: `6cd012f`. O plano foi criado no [PR #64](https://github.com/0tter-Dev/Keytography/pull/64), revisado e ativado no [PR #65](https://github.com/0tter-Dev/Keytography/pull/65) e implementado no PR #66.

**Impacto de versão:** `minor`, como previsto (configuração obrigatória nova em `Production`, cabeçalhos novos e `Hsts:MaxAgeDays`; nenhum endpoint, contrato, dependência ou migração alterado).

**Entregue:**

- Validação de configuração em `Production` (`ProductionConfigurationValidator`): `Jwt:Key` com pelo menos 32 bytes, chave de recuperação com parte privada e RSA de pelo menos 2048 bits, conexão com caminho absoluto, `Cors:AllowedOrigins` explícita com origens `https`, `AllowedHosts` diferente de `*` e topologia do proxy declarada; a API não sobe e a mensagem nomeia a chave sem o valor.
- Proxy confiável (`ProxySettings`, `UseTrustedForwardedHeaders`): `X-Forwarded-For`/`-Proto` só de `Proxy:KnownNetworks`, com `Proxy:Direct=true` como alternativa; rede `/0` recusada; loopback padrão descartado; conexão sem endereço remoto não é confiável.
- Cookie de refresh sempre `Secure` em `Production` (inclusive o que apaga a sessão), HSTS só em HTTPS de `Production` sem `includeSubDomains` nem `preload`, e `500` genérico por tratador explícito.
- Cabeçalhos de segurança em todas as respostas e `Cache-Control: no-store` em `/auth/*`, `/vault/*` e `/passwords/*`, em todos os ambientes (`ResponseHardening`).
- Documentação: [ADR-0009](../../decisions/ADR-0009-production-topology-and-configuration.md), capability `authentication-and-users`, seção "Rodando a API em Production" em `running-locally.md`, `README.md` da raiz (Current Scope; Quick Start e Stack sem mudança) e `ROADMAP.md`.

**Validação:** `dotnet test` em Debug e em Release: 241 aprovados, 0 falhas (194 existentes e 47 novos, em `ProductionHardeningTests`); build Release sem avisos; `npm test`, `lint`, `format:check` e `build` de `web/` sem arquivo alterado; `openapi.json` e `schema.d.ts` sem alteração; CI verde no PR e na `main` depois do merge. Prova por mutação: 33 mutações, 32 derrubaram um teste; a que sobreviveu (checagem explícita de `*` em CORS, redundante com `Uri.TryCreate`) foi removida; a tabela está na `Verification Matrix`.

**Verificação manual** (API em `Production`, banco descartável apagado ao final): 10 configurações inseguras recusadas, uma por vez, sem o valor na mensagem; com a configuração válida, `GET /health` `200` com os três cabeçalhos de segurança, `GET /auth/me` `401` com `no-store`, `Host` não permitido `400`, HSTS só quando `X-Forwarded-Proto` vem de rede declarada (e ausente sem o cabeçalho), e `Set-Cookie` do login por `http` simples com `secure; samesite=strict; httponly; path=/auth`; nenhum segredo no log. O roteiro mostrou que o `curl` a `localhost` chega como `::1`, então a rede declarada precisa incluir `::1/128` além de `127.0.0.0/8` para o teste local.

**Achados da implementação:** o framework confia em `X-Forwarded-*` de uma conexão sem endereço remoto (descartado por middleware, registrado no ADR-0009); o `Data Source` do `appsettings.json` é relativo, então "explícita" virou "caminho absoluto"; a chave de recuperação só com a parte pública importava sem erro, e agora é recusada ao subir.

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #66; o usuário aprovou o PR depois de revisá-lo.

**Limitações:** as três de `Known Limitations` seguem em aberto — sem rotação de `Jwt:Key` nem da chave de recuperação, validação só de formato e presença, e a confiança na declaração de `Proxy:KnownNetworks`. O log de `Production` ainda grava os tokens de verificação e de redefinição (`LoggingEmailSender`, tratado no `024`), e por isso a API ainda não deve ser exposta à internet antes dos planos `023`, `024`, `026` e `027`.
