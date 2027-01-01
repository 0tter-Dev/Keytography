---
id: keytography-023
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: high
sequence: 24
depends_on: [keytography-022]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "dotnet test (testes novos do limitador; os testes atuais continuam passando; governança documental)"
  - "web/: npm test, lint, format:check e build; api:types sem drift"
  - "verificação manual: estourar o limite de cada endpoint e ver a mensagem na interface, com banco descartável"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/reference/openapi.json
  - web/src/api/schema.d.ts
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Limite de tentativas nos endpoints de autenticação

## Objective

Impedir tentativa em massa de senha, de token e de cadastro, e o uso da API para encher a caixa de e-mail de terceiros, limitando as requisições aos endpoints de autenticação por endereço do cliente e por endereço mais conta, antes que o envio real de e-mail (024) exista.

## Context

Hoje nada limita tentativas: `login`, `register`, `verify-email`, `forgot-password`, `reset-password` e `change-password` aceitam qualquer ritmo, e a [capability de autenticação](../../capabilities/authentication-and-users/README.md) registra a limitação aceita de que quem tem um access token válido pode tentar adivinhar a senha atual de `change-password`. Com e-mail real (024), `register` e `forgot-password` passariam a poder mandar e-mail a um endereço de terceiros em qualquer volume. As senhas passam pelo Argon2id, caro de propósito: um fluxo de `login` ou `register` sem limite também é uma forma de esgotar a CPU do servidor.

O limitador vem do ASP.NET Core (`Microsoft.AspNetCore.RateLimiting`, já no framework: **nenhum pacote novo**) e guarda o estado na memória do processo, coerente com a instância única decidida para a implantação ([ADR-0002](../../decisions/ADR-0002-dek-session-cache.md) já assume cache por processo). O endereço do cliente vem da configuração de proxy confiável do `022`. Limitar **só por conta** foi descartado de propósito: deixaria um atacante bloquear a vítima de entrar; por isso o limite por conta vem sempre combinado com o endereço.

Toca autenticação e estado compartilhado: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Limitador** (`System.Threading.RateLimiting` do framework, janela deslizante, sem pacote novo) em `POST /auth/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` (anônimos, por endereço do cliente e, em `login` e `forgot-password`, também por endereço + identificador informado) e `POST /auth/change-password` (autenticado, por usuário). `refresh`, `logout` e o restante não entram (dependem de cookie ou token válido e têm custo baixo).
- **Dois níveis encadeados, em dois pontos do pipeline** (o identificador está no corpo):
  - **Nível 1, por endereço:** no pipeline (`UseRateLimiter`, depois de `UseAuthentication` e antes de `UseAuthorization`), **antes** de ler o corpo, de consultar o banco e de calcular qualquer hash. `change-password` usa o usuário como chave neste nível.
  - **Nível 2, por endereço + identificador:** em um filtro de endpoint depois que o corpo foi lido, ainda **antes** de consultar o banco e de calcular qualquer hash. Só o que passou do nível 1 chega aqui, o que mantém a memória limitada.
  - **Teto de 16 KB no corpo** dos endpoints limitados (hoje vale o padrão do servidor, de 30 MB); corpo maior responde `413`.
- **Chave do endereço:** o que a configuração de proxy do `022` entrega (`Connection.RemoteIpAddress`); IPv4 mapeado em IPv6 vira IPv4, IPv6 é agrupado por `/64`, e uma conexão **sem endereço remoto** cai em uma partição única compartilhada (falha fechado, nunca pula o limite). **Identificador:** aparado, normalizado (Unicode, minúsculas) e reduzido a um hash SHA-256 truncado; variações que se agrupam só deixam o limite mais estrito.
- **Todo pedido conta**, inclusive um login bem-sucedido: o limite decide antes de saber o resultado.
- **Valores configuráveis** em `RateLimiting:<Política>:PermitLimit` (1 a 1000) e `WindowSeconds` (1 a 86400), com padrão por política e validação no startup (valor fora do intervalo falha, como em `Sessions:*`); **não há chave para desligar** o limitador. Padrões: `login` 10 por 15 min por endereço e 5 por 15 min por endereço + identificador; `register` 5 por hora por endereço; `forgot-password` 5 por hora por endereço e 3 por hora por endereço + e-mail; `verify-email` e `reset-password` 10 por 15 min por endereço; `change-password` 5 por 15 min por usuário.
- **Resposta `429`** com `Retry-After` (segundos) e o mesmo corpo de problema genérico, sem dizer qual limite estourou nem se a conta existe.
- **CORS:** `Retry-After` passa a ser exposto (`WithExposedHeaders`) e o `429` carrega os cabeçalhos de CORS da origem permitida; sem isso o navegador esconde o cabeçalho e trata a resposta como falha de rede.
- **Contrato:** `429` (e `413`) declarados nos endpoints limitados; `docs/reference/openapi.json` e `web/src/api/schema.d.ts` regenerados (ADR-0004).
- **Interface web:** falha própria `rateLimited` (com `retryAfterSeconds` quando o cabeçalho vier) em login, cadastro, verificação, esqueci e redefinir senha e troca de senha, com a mensagem em `pt-BR` ("Muitas tentativas. Tente novamente em alguns minutos."). Hoje o `429` cai em `unknown` (genérico). Um `429` nunca derruba a sessão, nunca é tratado como "credenciais inválidas" e, na troca de senha, diz que **nada foi alterado** (diferente do "pode ter sido alterada" de rede e `5xx`).
- Os testes atuais (que fazem muitos logins do mesmo endereço) sobem os tetos pela configuração de teste, **sem desligar** o limitador.
- Provas por mutação na `Verification Matrix`.

## Out Of Scope

- Bloqueio de conta (lockout), CAPTCHA, listas de endereços, reputação de IP, WAF ou limite no proxy.
- Limite distribuído entre instâncias e persistência do estado entre reinícios.
- Teto global de concorrência para o hashing de senha.
- Limitar `refresh`, `logout`, `logout-all`, `me` e as rotas do cofre.
- Envio de e-mail e o teto de envios por destinatário (024).

## Approval

Aprovado pelo usuário em 2027-01-01, depois da revisão do plano contra o código e a interface atuais: "Concordo e aprovo, pode atualizar para realizarmos estes ajustes e então suba o PR documental". Os ajustes aprovados: o limite em dois níveis em dois pontos do pipeline (por endereço antes do corpo; por endereço + identificador depois de ler o corpo e antes do banco e do hash), com teto de 16 KB no corpo dos endpoints limitados; o limitador do framework em janela deslizante, com a configuração em segundos (`PermitLimit` e `WindowSeconds`) e testes de expiração com janelas reais de 1 a 2 s; `Retry-After` exposto no CORS e `429` com os cabeçalhos de CORS; todo pedido contando, inclusive login bem-sucedido; chave do endereço (IPv4 mapeado, IPv6 por `/64`, conexão sem endereço numa partição única); `UseRateLimiter` depois de `UseAuthentication` e antes de `UseAuthorization`; falha `rateLimited` própria na interface; números atualizados (241 testes de backend e 719 da interface); o `resend-verification` do `024` no mesmo limitador; e normalização do identificador por hash. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização das capabilities de `authorized_capabilities`; o texto final dessas seções, e os detalhes de `Implementation Clarifications`, são revisados pelo usuário no PR que ativa o plano. Esta mudança toca autenticação e estado compartilhado: a aprovação humana explícita exigida pelo `AGENTS.md` é a deste registro.

## Acceptance Criteria

- Passado o limite de cada endpoint listado, a requisição seguinte responde `429` com `Retry-After`; as que ficam dentro do limite respondem como hoje. O `429` de uma origem permitida traz `Access-Control-Allow-Origin` e expõe `Retry-After` (`Access-Control-Expose-Headers`).
- O limite por endereço vale para identificadores diferentes (varrer logins de um mesmo endereço é contido) e o limite por endereço + identificador vale para endereços diferentes **sem** afetar quem usa um endereço novo (um atacante não bloqueia a vítima de outro endereço).
- Uma requisição recusada no nível 1 não lê o corpo; recusada em qualquer nível, não consulta o banco nem executa hash de senha. Um corpo acima de 16 KB nos endpoints limitados responde `413`.
- `429` de `forgot-password`, `login` e `register` é idêntico para conta existente e inexistente.
- `POST /auth/change-password` acima do limite não chega a verificar a senha atual.
- `openapi.json` e `schema.d.ts` regenerados e sem drift; a interface mostra a mensagem de `429` em cada tela afetada, sem mudar a sessão.
- A configuração fora do intervalo aceito falha ao subir; os 241 testes de backend e os 719 da interface continuam passando.
- O `README.md` da raiz reflete o estado real (limites e configuração).
- O CI permanece verde.

## Validation

- `dotnet test` (241 testes atuais mais os novos); `npm test`, `lint`, `format:check`, `build` e `api:types` em `web/`.
- Verificação manual com banco descartável: estourar o limite de `login` e de `forgot-password` e ver a mensagem na interface; o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **O limite nunca revela conta:** `429` depende só do endereço e do identificador que o cliente mandou, nunca de a conta existir ou de a senha estar certa.
2. **Ninguém bloqueia a vítima:** o limite por identificador sempre inclui o endereço; um endereço diferente nunca é afetado pelo estouro de outro.
3. **Recusado é barato:** quem passou do limite não custa consulta ao banco nem Argon2id. No nível por endereço também não custa leitura de corpo; no nível por identificador custa só a leitura do corpo, limitada a 16 KB. (A autenticação de um pedido com token válido consulta a sessão no banco antes do limite; o invariante fala de hash e de verificação de senha.)
4. **Memória limitada:** o número de partições não cresce sem limite com identificadores inventados (o nível por endereço vem primeiro, partição ociosa expira, identificador é hash de tamanho fixo).
5. **Endereço confiável, sem atalho:** o endereço usado é o que a configuração de proxy do `022` entrega; um `X-Forwarded-For` forjado não muda de partição; uma conexão sem endereço remoto cai numa partição única (falha fechado), nunca fica sem limite.
6. **Limite não derruba sessão nem vira "senha errada":** `429` nunca é lido pela interface como 401, credencial inválida ou falha de rede; por isso ele sempre carrega os cabeçalhos de CORS e expõe `Retry-After`.
7. **Quem está dentro do limite não percebe:** o comportamento, as mensagens e os códigos dos endpoints dentro do limite são os de hoje.

Modos de falha:

- **Reinício:** o estado zera (um atacante ganha uma janela nova); aceito, ver `Known Limitations`.
- **Muitos endereços (botnet) ou IPv6 rotativo:** o agrupamento por `/64` contém o segundo; o primeiro não é contido por este plano.
- **Vários usuários atrás de um mesmo endereço (NAT, escritório):** compartilham o limite por endereço; os padrões são folgados o bastante para uso normal e configuráveis.
- **Relógio:** a janela não deve depender do relógio de parede (mudança de hora não abre nem fecha janela); a implementação confirma que o limitador do framework (relógio monotônico) já garante isso e, se não garantir, registra a diferença em `Implementation Clarifications`. O limitador do framework não aceita o `TimeProvider` de teste: a expiração é testada com janelas reais de 1 a 2 s.
- **`429` sem CORS:** o navegador o trata como falha de rede (e a troca de senha diria "pode ter sido alterada"); o limitador roda depois do CORS e a resposta é testada com `Origin`.
- **Corpo enorme ou identificador enorme:** o teto de 16 KB responde `413` antes do nível por identificador; o identificador vira hash de tamanho fixo.
- **Conexão sem endereço remoto** (socket Unix, servidor de teste): partição única compartilhada, nunca sem limite.
- **Requisições simultâneas no limite:** N requisições concorrentes nunca passam do limite configurado (teste com concorrência real, não só em sequência).
- **Identificador hostil** (vazio, com caracteres de controle ou Unicode equivalente): aparado, normalizado e reduzido a hash de tamanho fixo antes de virar chave.
- **Resposta `429` perdida ou repetida pelo cliente:** a interface não reenvia sozinha; o `Retry-After` só informa.
- **Troca de senha com `429`:** a senha não foi verificada nem alterada; a mensagem diz isso.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Estado em memória: reinício zera os contadores; só vale para uma instância.
- Não contém um ataque distribuído por muitos endereços (só custo e ritmo por endereço).
- Sem teto global de concorrência para o Argon2id: muitos endereços diferentes ainda somam CPU.
- Quem compartilha endereço compartilha limite por endereço.
- O limite não fecha a limitação do `refresh` e do `logout`, que não são limitados.
- Todo pedido conta, inclusive os bem-sucedidos: quem faz mais logins legítimos que o limite em uma janela precisa esperar.
- Janela deslizante em memória: o limite vale por instância, e os testes de expiração dependem de janelas reais curtas.
- O `Retry-After` é a janela da política (um teto): a espera real pode ser menor.
- Pedidos de preflight do CORS (`OPTIONS`) são respondidos antes do limitador e não contam.

## Implementation Clarifications

- **Dois pontos do pipeline.** O nível 1 usa o `UseRateLimiter` do framework com uma política nomeada por endpoint (`RequireRateLimiting`), na ordem `UseCors`, `UseAuthentication`, `UseRateLimiter`, `UseAuthorization`, `UseRequestBodyLimit` (depois da ordem do `022`: proxy, cabeçalhos de segurança, tratador de erro e HSTS). O nível 2 é um filtro de endpoint (`AuthRateLimiter`, o mesmo limitador particionado, com a chave `endereço + hash do identificador`) que roda depois de o corpo ser vinculado e antes do handler. Os dois devolvem o mesmo `429` (`TooManyAttemptsResult`).
- **`Retry-After` é a janela da política, não a espera exata.** A lease do limitador em janela deslizante do framework lista o metadado `RETRY_AFTER` mas não entrega o valor (`TryGetMetadata` devolve `false`; a de janela fixa entrega), confirmado em um teste descartável. Passada uma janela inteira toda tentativa contada já expirou, então a janela é um teto seguro; a espera real pode ser menor. No nível 1 a política vem do metadado do endpoint (`EnableRateLimitingAttribute`).
- **Relógio.** O assembly do framework (.NET 10.0.12) referencia `Stopwatch.GetTimestamp` e nenhum `DateTime.UtcNow`/`Now`: a janela é monotônica. Conferido pelos metadados do assembly, **não** por um teste que mude o relógio de parede (não há como fazê-lo daqui). O limitador não aceita o `TimeProvider` de teste; a expiração é testada com janela real de 1 s.
- **Teto de 16 KB por middleware próprio** (`UseRequestBodyLimit`), não pelo `RequestSizeLimit`: recusa com `413` pelo `Content-Length`, define `IHttpMaxRequestBodySizeFeature` quando o servidor o oferece (Kestrel) e envolve o corpo em um fluxo que recusa ao passar do teto. O fluxo existe porque o servidor de teste não tem a feature e porque o corpo em pedaços não traz `Content-Length`. O caminho do Kestrel (`feature`) só foi exercitado na verificação manual.
- **Configuração.** `RateLimiting:<Política>:PermitLimit` e `WindowSeconds` com as políticas `Login`, `Register`, `ForgotPassword`, `VerifyEmail`, `ResetPassword`, `LoginIdentifier`, `ForgotPasswordIdentifier` e `ChangePassword`. A configuração de teste (`ApiFactory`) sobe todas ao teto aceito (1000 por hora), sem desligar o limitador; os testes do limite sobrescrevem só a política que exercitam.
- **Memória observável.** `AuthRateLimiter.PartitionsCreated` conta as partições do nível 2 criadas (o teste da memória limitada o usa).
- **Endereço.** `RateLimitKeys.Address`: `addr:none` sem endereço remoto, IPv4 mapeado vira IPv4, IPv6 usa os 64 bits da rede. `RateLimitKeys.User` cai no endereço sem token válido.
- **Interface.** `AuthFailureInfo` (`kind` e `retryAfterSeconds`) substitui o tipo simples nas telas; `429` é tratado uma vez em `run()` (autenticação) e em `changePassword`, antes do mapeamento por status, e `parseRetryAfter` só aceita segundos inteiros de 1 a 86400.
- **`413` com corpo problem+json.** Sem corpo, o Kestrel responde `413` vazio (`Content-Length: 0`), o que divergiria do contrato (`ProducesProblem(413)`). O middleware completa, depois do `next`, toda resposta `413` ainda não iniciada com o mesmo `application/problem+json` do `429`; os testes conferem o tipo e o `status` nos dois caminhos (com e sem `Content-Length`).
- O `resend-verification` do `024` entra como política anônima por endereço + e-mail, igual à do `forgot-password` (não é implementado aqui).

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Limite por endpoint e `Retry-After` | teste de integração por endpoint, com tetos pequenos | remover a política de um endpoint: o `429` não vem, falha |
| 1: `429` idêntico para conta existente e inexistente | teste comparando status, cabeçalhos e corpo | usar o resultado da busca da conta na chave: diferença, falha |
| 2: sem bloquear a vítima | teste: endereço A estoura o identificador X; endereço B usa X normalmente | tirar o endereço da chave por identificador: B é bloqueado, falha |
| 3: recusado é barato | teste com hasher e contexto de banco que contam chamadas; no nível 1 o corpo não é lido | mover o limitador para depois do hash ou da consulta: contador sobe, falha |
| Teto de corpo e identificador hostil | corpo acima de 16 KB responde `413`; identificador vazio, enorme, com controle e Unicode equivalente | remover o teto ou a normalização: falha |
| `429` com CORS | teste com `Origin` permitido: `Access-Control-Allow-Origin` e `Access-Control-Expose-Headers: Retry-After` no `429` | remover a exposição do cabeçalho: falha |
| Chave do endereço | IPv4 mapeado, `/64` do IPv6 e conexão sem endereço numa partição única | tirar o agrupamento ou pular o limite sem endereço: falha |
| 4: memória limitada | teste: milhares de identificadores de um endereço já limitado não criam partições | criar partição antes do nível por endereço: contagem cresce, falha |
| Concorrência no limite | teste com requisições simultâneas reais: passam no máximo o limite | trocar a contagem por leitura e escrita separadas: passa mais que o limite, falha |
| 5: proxy | teste com `X-Forwarded-For` de fora e de proxy declarado | confiar em qualquer origem: troca de partição, falha |
| 6 e a mensagem na interface | testes RTL por tela (`429` não encerra sessão; troca de senha diz "nada foi alterado") | tratar `429` como 401 ou como rede: falha |
| Contrato | `api:types` e teste de drift do OpenAPI | esquecer de regenerar: falha |
| 7: dentro do limite como hoje | os 241 e os 719 testes existentes | qualquer regressão falha |

### Resultado da verificação (entrega)

- **Suítes:** backend 296 testes (241 existentes + 55 novos) em Debug e Release, 0 falhas, 0 avisos no build Release; governança e nomes de branch (57); web 769 testes (os 719 existentes, sem alteração de expectativa, + 50 novos), `lint`, `format:check`, `build` e `api:types` sem deriva.
- **Invariante 7:** nenhum teste existente precisou de exceção: a configuração de teste (`ApiFactory`) só sobe os tetos para 1000 por hora.
- **Mutação, backend (57 mutantes em `RateLimiting/`, `Program.cs` e `AuthEndpoints.cs`):** todos morreram, exceto `kestrel body feature not set`, que não é observável no servidor de teste (ele não oferece `IHttpMaxRequestBodySizeFeature`); esse caminho foi verificado à mão contra o Kestrel real (ver abaixo). Quatro mutantes sobreviveram na primeira rodada e cada um virou correção: a checagem de `Content-Length` e o `catch` de `413` eram código redundante com o fluxo limitado (removidos; o corpo do `413` passou a ser escrito depois do `next`, ver Implementation Clarifications); o `Retry-After` do nível do identificador e o identificador com par substituto solto não tinham teste (testes novos, agora matam). Os mutantes do corpo foram repetidos sobre o código final e morreram.
- **Mutação, interface (9 mutantes em `auth-api`, `account-api`, `retry-after`, `AuthError`, `ChangePasswordForm`, `LoginPage`):** todos morreram.
- **Verificação manual** (banco descartável, API em Development com tetos baixos, Kestrel real, interface no navegador): login errado 3× mostra "Login ou senha incorretos." e a 4ª "Muitas tentativas. Tente novamente em 2 minutos." (3× `401` e `429`); `forgot-password` 2× `200` idêntico e a 3ª com a mesma mensagem; `change-password` 2× `400` ("Senha atual incorreta.") e a 3ª "Muitas tentativas. Nada foi alterado. Tente novamente em 2 minutos.", com a sessão ativa e os campos preenchidos; depois de passada a janela o limite liberou sozinho; o `429` chega ao navegador legível (`Access-Control-Expose-Headers: Retry-After`), com `Retry-After: 120`; corpo de 20 KB em `register`, com `Content-Length` e em pedaços, responde `413` com `application/problem+json`; corpo pequeno segue para a validação (`400`); endpoint sem teto (`refresh`) aceita corpo maior.

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: política de limites, fim da limitação aceita de `change-password` sem limite de tentativas e as limitações novas.
- `docs/capabilities/web-interface/README.md`: tratamento de `429` nas telas de autenticação e de configurações.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerados com o `429`.
- `README.md` (raiz): Current Scope (limite de tentativas) e configuração; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/running-locally.md`: valores de `RateLimiting:*` e como estourar o limite para conferir.
- `docs/ROADMAP.md`: link do plano na pasta `review/`. `docs/STATUS.md`: o marco entra no fechamento.

## Outcome

Entregue em 2027-01-01 pelo [PR #69](https://github.com/0tter-Dev/Keytography/pull/69), aprovado e mergeado pelo usuário na `main` com squash (`86c06c6`). Commit da branch: `d7ea88b`. O plano foi criado no [PR #64](https://github.com/0tter-Dev/Keytography/pull/64), revisado e ativado no [PR #68](https://github.com/0tter-Dev/Keytography/pull/68) e implementado no PR #69.

**Impacto de versão:** `minor`, como previsto (`429` e `413` declarados no contrato dos seis endpoints, configuração `RateLimiting:*` nova com padrões; nada removido nem renomeado e nenhuma dependência nem migração nova).

**Entregue:**

- Limite de tentativas (`RateLimiting/`, janela deslizante do framework, em memória, relógio monotônico): nível 1 por endereço (por usuário em `change-password`) no pipeline, antes do corpo, do banco e do hash; nível 2 por endereço + identificador (hash SHA-256 truncado do login ou e-mail normalizado) em `login` e `forgot-password`, em um filtro de endpoint antes do banco e do hash, com o endereço sempre na chave e partições ociosas que expiram.
- Resposta `429` `application/problem+json` genérica, igual para conta existente e inexistente, com `Retry-After` (a janela da política: a lease da janela deslizante não informa a espera) exposto no CORS, e `413` problem+json para corpo acima de 16 KB nos endpoints limitados.
- Chave do endereço: o que a configuração de proxy do `022` entrega; IPv4 mapeado vira IPv4, IPv6 por /64 e conexão sem endereço numa partição única.
- Configuração `RateLimiting:<Política>:PermitLimit` e `WindowSeconds` validada ao subir, sem chave para desligar.
- Interface: falha `rateLimited` nas cinco telas de autenticação e na troca de senha ("Muitas tentativas…", "Nada foi alterado" na troca), sem mexer na sessão nem na tela.
- Contrato, README, capabilities e guia local atualizados; `openapi.json` e `schema.d.ts` regenerados.

**Validação final:** `dotnet test` com 296 testes (241 existentes + 55 novos) em Debug e Release, 0 avisos no build Release e governança com 57; web com 769 testes, `lint`, `format:check`, `build` e `api:types` sem deriva. Prova por mutação: 56 dos 57 mutantes do backend e 9 de 9 da interface mortos (o sobrevivente, `kestrel body feature not set`, só é observável no Kestrel real e foi verificado à mão). Verificação manual com banco descartável, Kestrel real e a interface no navegador: limite de `login`, `forgot-password` e `change-password` visto na tela, `413` com e sem `Content-Length`, `429` legível pelo navegador (CORS). Detalhes na Verification Matrix. Achado na verificação: o Kestrel respondia `413` sem corpo, divergindo do contrato; corrigido antes do merge, com teste.

**Limitações aceitas (vale a leitura antes do `024`):** estado em memória (reinício zera; uma instância só); não contém ataque distribuído por muitos endereços nem é teto global de concorrência do Argon2id; quem compartilha endereço (NAT) compartilha o limite; `refresh` e `logout` seguem sem limite; o `Retry-After` pode exagerar a espera. O `resend-verification` do `024` deve usar o mesmo limitador.
