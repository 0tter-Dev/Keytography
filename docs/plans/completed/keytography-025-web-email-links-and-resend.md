---
id: keytography-025
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 26
depends_on: [keytography-024]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
decision_records:
  - docs/decisions/ADR-0011-email-links-token-in-fragment.md
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (testes novos dos links do e-mail, da configuração Web:BaseUrl e da recodificação do corpo pelo MimeKit; governança documental) em Debug e em Release, sem avisos"
  - "npm run api:types sem deriva (o contrato da API não muda)"
  - "provas por mutação de cada invariante, registradas na Verification Matrix"
  - "verificação manual no navegador: abrir o link do e-mail de verificação e o de redefinição, e reenviar a verificação, com banco descartável"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/decisions/README.md
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Links nos e-mails e reenvio da verificação na interface web

## Objective

Poupar a pessoa de copiar e colar o token: o e-mail traz um link que abre a tela certa já com o token preenchido, e a tela de verificação oferece "Reenviar e-mail" para quem não recebeu.

## Context

Depois do `024` o token chega por e-mail, mas a pessoa ainda precisa copiá-lo para a tela `/verify-email` ou `/reset-password`, que hoje só aceitam colar o token (sem leitura de endereço). O `024` criou `POST /auth/resend-verification` e o teto por conta; a interface ainda não o usa.

Decidido no planejamento (2026-12-30): o token vai no **fragmento** do endereço (`#token=...`), que o navegador não envia ao servidor, não vai em `Referer` e não aparece em log de acesso do proxy. O texto com o token continua no e-mail como alternativa manual. O token, a validade e o uso único são os de hoje.

Estado do código confirmado na revisão de 2027-01-01 (contra a `main` em `cf8806c`):

- `AuthEmailTemplates.Create` monta os dois e-mails só com o token em uma linha própria; o token é `Convert.ToHexString` de 32 bytes (`[0-9A-F]{64}`, maiúsculas) e o servidor o compara sem ignorar a caixa. O remetente de log (`Development`) grava o corpo inteiro, link incluído.
- `/verify-email` e `/reset-password` ficam **fora** do `GuestOnly` (funcionam com ou sem sessão) e seus campos de token só aceitam texto colado (o esquema exige apenas "não vazio"). A interface usa `createBrowserRouter`, que guarda `idx` e `key` em `history.state`.
- O atalho do login para `403` é só um `<Link to="/verify-email">`, sem formulário. O `register` navega para `/verify-email`.
- `POST /auth/resend-verification` responde `200` com a mesma mensagem em todos os casos e não valida o formato do e-mail; o `429` do `023` já tem tratamento na interface (`rateLimited`, com espera quando há `Retry-After`).
- Nenhum endpoint muda neste plano: `openapi.json` e `schema.d.ts` não precisam ser regenerados (o teste de deriva continua valendo).

Toca o fluxo de autenticação (a entrega e a leitura do token), então o [AGENTS.md](../../../AGENTS.md) exige aprovação humana explícita. Não passa pelo [Design Gate](../README.md#design-gate) porque nenhuma regra de autenticação muda, mas a aprovação do usuário cobre `Invariants And Failure Modes` e `Known Limitations`, e as invariantes valem do mesmo jeito. A decisão "token no fragmento, confirmação só por ação da pessoa" cruza as duas capabilities e é política durável: vira o `ADR-0011`.

## Scope

- **API, configuração `Web:BaseUrl`:** origem da interface usada nos links. Regras, validadas ao subir (cada mensagem nomeia a chave, nunca o valor, como no `022` e no `024`):
  - presente e inválida falha em **qualquer** ambiente: precisa ser uma origem absoluta, só com esquema, host e porta opcional (sem caminho, consulta, fragmento nem credenciais); `http` só com host de loopback (`localhost`, `127.0.0.1`, `[::1]`) e fora de `Production`;
  - `Production` exige a chave (origem `https`) e que ela seja igual, depois de normalizada, a um item de `Cors:AllowedOrigins`;
  - normalização antes de montar o link: esquema e host em minúsculas, sem barra final nem porta padrão;
  - fora de `Production`, ausente vale `http://localhost:5173` (o padrão do CORS).
  - O domínio do link vem **só** de `Web:BaseUrl`, nunca de cabeçalho da requisição (`Host`, `Origin`, `X-Forwarded-Host`).
- **API, e-mails** (pt-BR, texto simples, assuntos mantidos): `{BaseUrl}/verify-email#token=<token>` e `{BaseUrl}/reset-password#token=<token>`, mantendo o token em texto no corpo. Texto da verificação: "Para confirmar seu e-mail, abra o link a seguir (vale por {prazo}):", o link, "Se o link não abrir, copie o token abaixo e cole na tela de confirmação:", o token e a frase final de hoje. Texto da redefinição: "Para redefinir sua senha, abra o link a seguir (vale por {prazo}):", o link, "Se o link não abrir, copie o token abaixo e cole na tela de redefinição:", o token e a frase final de hoje. O link nunca leva o token em caminho nem em consulta.
- **Interface, leitura do fragmento:** `/verify-email` e `/reset-password` leem `#token=`, aceitam só o valor que casa exatamente com `^[0-9A-F]{64}$` (o formato que o servidor emite), preenchem o campo e **removem o fragmento do endereço pelo roteador** (`navigate({ hash: '' }, { replace: true })`, nunca um `history.replaceState` direto, que apagaria o `idx` e a `key` do `history.state`) logo em seguida. **Não confirmam sozinhas:** a pessoa clica em "Confirmar" (um leitor de link de e-mail que execute JavaScript não consome o token).
- **Interface, reenvio:** um formulário de reenvio **só em `/verify-email`** (o atalho do login para `403` continua sendo o link para essa tela, sem preencher o e-mail: o identificador digitado no login não viaja por estado de navegação nem por endereço). Campo de e-mail (mesma regra do `forgot-password`) e botão "Reenviar e-mail" que chama `POST /auth/resend-verification`. A mensagem de sucesso é sempre a mesma ("Se houver uma conta aguardando confirmação, enviamos um novo e-mail", texto do arquivo de tradução, não o do servidor). O botão fica desabilitado durante o pedido e por 60 s depois de **qualquer resposta do servidor** (`200` ou `429`), não depois de falha de rede ou erro inesperado; a espera é só conforto (o limite de verdade é o do servidor), a contagem regressiva não é anunciada a cada segundo pelo leitor de tela, e o `429` usa a mensagem do `023`.
- **Testes e verificações:** backend dos dois e-mails e da configuração `Web:BaseUrl`; teste que passa o corpo pelo `SmtpEmailSender` (MimeKit) e confere o link e o token íntegros depois de decodificar; teste que amarra o formato do token emitido ao mesmo regex da interface; RTL das telas; captura SMTP local que decodifica o e-mail na verificação manual; provas por mutação na `Verification Matrix`.
- **Textos** em `pt-BR` no arquivo de tradução.
- **`ADR-0011`** (token no fragmento e confirmação só por ação da pessoa) e entrada no índice de ADRs, escritos na entrega.

## Out Of Scope

- Confirmar a verificação ou redefinir a senha automaticamente ao abrir o link.
- Link mágico de login, links profundos para Mobile ou Desktop, e-mail em HTML.
- Preencher o e-mail do reenvio a partir do login ou do cadastro.
- Mudar o formato, a validade ou o armazenamento dos tokens.
- Mudar endpoints ou o contrato da API.
- Cabeçalhos de segurança da interface (`026`); desativar o rastreamento de cliques do provedor SMTP (configuração do usuário, documentada aqui e no guia de implantação do `026`).

## Approval

Aprovado pelo usuário em 2027-01-01, depois da revisão do plano contra o código atual: "Concordo com suas sugestões, atualize e ajuste estes pontos e então suba o PR documental". Os ajustes aprovados: (1) o reenvio tem formulário só em `/verify-email`, com o atalho do login inalterado e sem preencher o e-mail; (2) o fragmento é removido pelo roteador (`navigate` com `replace`), não por `history.replaceState` direto; (3) o cliente aceita exatamente `^[0-9A-F]{64}$` e um teste de backend amarra o formato emitido a esse regex; (4) regras de `Web:BaseUrl` (inválida falha em qualquer ambiente, `http` só em loopback fora de `Production`, `Production` exige a chave e a compara, normalizada, com `Cors:AllowedOrigins`, padrão de desenvolvimento `http://localhost:5173`, mensagens sem valor); (5) teste de recodificação do corpo pelo MimeKit e captura SMTP que decodifica o e-mail na verificação manual; (6) contrato da API inalterado, sem regenerar `openapi.json` e `schema.d.ts`, e `Web:BaseUrl` no guia `running-locally.md`; (7) espera de 60 s a partir de qualquer resposta do servidor (`200` ou `429`), sem anunciar a contagem a cada segundo; (8) texto dos e-mails como em `Scope`; (9) a aprovação cobre também `Invariants And Failure Modes` e `Known Limitations`. Decisões: (A) aceita a limitação do rastreamento de cliques do provedor (registrada em `Known Limitations`, no guia e no `026`); (B) cria o `ADR-0011` na entrega; (C) a leitura e atualização das capabilities `authentication-and-users` e `web-interface`, as duas de `authorized_capabilities`. Esta mudança toca o fluxo de autenticação: a aprovação humana explícita exigida pelo `AGENTS.md` é a deste registro.

## Acceptance Criteria

- O e-mail de verificação e o de redefinição trazem o link de `Web:BaseUrl` com o token no fragmento e o token em texto; o link nunca contém o token em caminho ou em query string, e depois de passar pelo `SmtpEmailSender` (MimeKit) o link e o token chegam íntegros.
- Abrir o link preenche o campo do token, o fragmento some do endereço e do histórico (voltar não o traz de volta), e nada é enviado até a pessoa confirmar.
- Fragmento ausente, malformado, com formato inesperado (fora de `^[0-9A-F]{64}$`) ou com parâmetros extras é ignorado: o campo fica vazio, sem erro.
- O token lido do fragmento não vai para `localStorage`, `sessionStorage`, título da aba, console nem requisição alguma antes da confirmação.
- "Reenviar e-mail" (só em `/verify-email`) responde sempre com a mesma mensagem (conta existente ou não), desabilita o botão durante o pedido e por 60 s depois de qualquer resposta do servidor, e mostra a mensagem do `023` no `429`; a contagem não é anunciada a cada segundo.
- `Web:BaseUrl` presente e inválida faz a API falhar ao subir em qualquer ambiente; em `Production` ausente ou diferente de todos os itens de `Cors:AllowedOrigins` também; nenhuma mensagem de erro imprime o valor.
- O domínio do link não muda com `Host`, `Origin` nem `X-Forwarded-Host` hostis.
- O texto novo vem do arquivo de tradução; teclado e leitor de tela funcionam nos campos e botões novos como nas demais telas.
- O contrato da API não muda: `openapi.json` e `schema.d.ts` continuam sem deriva.
- `README.md` da raiz e capabilities refletem o estado real; o `ADR-0011` e seu índice existem.
- Os 459 testes de backend e os 769 da interface continuam passando; o CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` em Debug e em Release, sem avisos; `dotnet test --filter "FullyQualifiedName~DocumentationGovernance|FullyQualifiedName~BranchNaming"`; `npm run api:types` sem deriva.
- Provas por mutação de cada invariante e de cada regra nova da `Verification Matrix`, com o resultado no `Outcome`.
- Verificação manual no navegador com banco descartável, o remetente `Log` (o log traz o link) e, para o e-mail decodificado, um SMTP local de captura em loopback: cadastro, abrir o link, confirmar, pedir redefinição, abrir o link, redefinir, e reenviar a verificação; conferir a barra de endereço e o `history.length` depois da leitura do fragmento. O resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Token fora de servidor, histórico e `Referer`:** só o fragmento carrega o token; depois de lido ele é removido do endereço.
2. **Nunca confirmar sem ação da pessoa:** abrir ou pré-visualizar o link não verifica e-mail nem redefine senha.
3. **Token só como texto:** nunca entra em HTML, `dangerouslySetInnerHTML`, título, `console.*` nem armazenamento do navegador.
4. **Resposta de reenvio igual para todos:** a interface não distingue conta existente de inexistente.
5. **Link só para a origem configurada:** o domínio do link vem de `Web:BaseUrl`, nunca de cabeçalho da requisição (`Host`, `Origin`, `X-Forwarded-Host`).
6. **Formato do token acoplado nos dois lados:** o que a API emite é exatamente o que a interface aceita do fragmento (`^[0-9A-F]{64}$`); a remoção do endereço passa pelo roteador e não corrompe o `history.state`.

Modos de falha:

- **Link aberto em outro navegador ou dispositivo:** funciona (o token vale por si); se a sessão de outra conta estiver aberta, a tela segue funcionando com ou sem sessão, como hoje.
- **Fragmento com token de outra finalidade** (verificação na tela de redefinição): o servidor recusa como token inválido, com a mensagem de hoje.
- **Fragmento enorme, repetido, em minúsculas ou com Unicode:** recusado pela checagem de formato antes de tocar no campo.
- **Link já usado ou vencido:** o servidor responde como hoje (erro de token), sem pista sobre a conta.
- **Remoção do fragmento falha ou é bloqueada:** o token fica no campo, a pessoa pode seguir; nada é gravado em outro lugar.
- **Duas abas com o mesmo link:** a segunda confirmação falha por token já usado, com a mensagem de hoje.
- **`Web:BaseUrl` com barra final ou caixa diferente:** normalizada antes de montar o link e antes de comparar com o CORS.
- **Reenvio por duplo clique:** um clique, um pedido (botão desabilitado durante o pedido e na espera).
- **Corpo recodificado ou com linha quebrada no transporte:** o link e o token chegam íntegros depois de decodificar (teste pelo MimeKit); um cliente que quebre a linha do link ainda oferece o token em texto logo abaixo.
- **Provedor SMTP que reescreve os links (rastreamento de cliques):** o endereço de destino, com o fragmento, passa pelo servidor do provedor (ver `Known Limitations`).

## Known Limitations

Aprovadas no `Approval` ao ativar o plano.

- O token fica visível no campo até a confirmação (na tela e para quem estiver olhando); é o preço de não confirmar automaticamente.
- Quem abre o link em um dispositivo diferente do cadastro ainda precisa entrar de novo.
- A espera de 60 s do botão é só da interface: recarregar a página a reinicia (o limite real é o servidor).
- **Rastreamento de cliques do provedor:** provedores SMTP que reescrevem os links passam o endereço de destino (com o fragmento, portanto o token) pelo servidor deles. É preciso desativar o rastreamento de cliques no provedor; o guia `running-locally.md` e, na implantação, o guia do `026` dizem isso. O código não tem como detectar.
- O reenvio só existe em `/verify-email`: quem chega pelo atalho do login digita o e-mail de novo.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Link no e-mail com `Web:BaseUrl` | teste de backend dos dois e-mails (token só no fragmento) | pôr o token em query string: falha |
| Link e token íntegros depois do MimeKit | teste que passa o corpo pelo `SmtpEmailSender` e decodifica | quebrar a linha do link no corpo: falha |
| 5: origem do link | teste com `Host`, `Origin` e `X-Forwarded-Host` hostis | usar o `Host` da requisição: falha |
| `Web:BaseUrl` | testes de inicialização para cada regra (inválida em qualquer ambiente, `http` fora de loopback, ausente em `Production`, fora do `Cors:AllowedOrigins`, com caminho, consulta, fragmento ou credenciais) e da normalização | remover cada regra: passa a subir, falha |
| 6: formato do token | teste de backend que casa o token emitido e o do link com `^[0-9A-F]{64}$`; teste RTL com o mesmo regex | aceitar `[0-9A-Fa-f]{64}` no cliente ou mudar o formato emitido: falha |
| 1: fragmento lido e removido | teste RTL com `#token=` nas duas telas (`location.hash` vazio depois) e conferência no navegador (endereço e `history.length`) | não remover o fragmento: o endereço mantém o token, falha |
| 6: roteador, não `history.replaceState` direto | teste RTL: a navegação feita é `replace` e o `history.state` do roteador continua com `idx` e `key` | trocar por `replaceState(null, …)`: falha |
| 2: sem confirmar sozinha | teste RTL: nenhuma chamada de API antes do clique | submeter ao carregar: falha |
| Formato inválido ignorado | teste RTL com casos hostis (curto, longo, minúsculas, Unicode, parâmetros extras) | aceitar qualquer valor: falha |
| 3: sem armazenamento nem log | teste RTL espiando `Storage`, `console` e título | gravar o token em `sessionStorage`: falha |
| 4: reenvio igual | teste RTL com resposta de conta existente e inexistente | mensagem diferente por resposta: falha |
| Reenvio só em `/verify-email` e atalho do login inalterado | teste RTL do login com `403` (link, sem formulário nem e-mail na navegação) | levar o identificador do login na navegação: falha |
| Espera, duplo clique e `429` | testes RTL com relógio simulado: espera após `200` e `429`, nenhuma após falha de rede, sem anúncio por segundo | remover a espera ou o bloqueio: falha |
| Contrato | `api:types` e teste de deriva | não se aplica (nenhum endpoint muda) |
| Fluxo real no navegador | verificação manual | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: links nos e-mails, `Web:BaseUrl` e a regra do fragmento.
- `docs/capabilities/web-interface/README.md`: leitura do fragmento, reenvio da verificação e as limitações.
- `docs/decisions/` e `docs/decisions/README.md`: `ADR-0011` (token no fragmento, confirmação só por ação da pessoa) e entrada no índice.
- `README.md` (raiz): Current Scope; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/running-locally.md`: `Web:BaseUrl` na tabela de `Email:*`/`Web:*`, como seguir o link do log em desenvolvimento e o aviso sobre o rastreamento de cliques do provedor.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: constatação deliberada de que não mudam (nenhum endpoint muda).
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2027-01-02 pelo [PR #76](https://github.com/0tter-Dev/Keytography/pull/76), aprovado e mergeado pelo usuário na `main` com squash (`4ba7569`). Commit da branch: `0ac5de0`. O plano foi revisado e ativado no [PR #75](https://github.com/0tter-Dev/Keytography/pull/75) e implementado no PR #76.

**Impacto de versão:** `minor`, como previsto (configuração `Web:BaseUrl` nova e obrigatória em `Production`, texto novo nos dois e-mails e funcionalidade nova na interface; nenhum endpoint, DTO ou contrato da API mudou, então `openapi.json` e `schema.d.ts` ficaram como estavam).

**Entregue:**

- `Web:BaseUrl` (`WebBaseUrl`): única fonte do domínio do link, nunca `Host`, `Origin` nem `X-Forwarded-Host`. Presente e inválida falha ao subir em qualquer ambiente (origem absoluta só com esquema, host e porta; `http` só em loopback fora de `Production`); `Production` exige a chave, `https` e igualdade, normalizada, com um item de `Cors:AllowedOrigins`; ausente fora de `Production` vale `http://localhost:5173`. As mensagens nomeiam a chave e nunca o valor.
- E-mails de verificação e de redefinição com `{Web:BaseUrl}/verify-email#token=<token>` e `{Web:BaseUrl}/reset-password#token=<token>`, mais o token em texto como alternativa; o token nunca vai em caminho nem em consulta. O `EmailTokenIssuer` passa a montar o link.
- Interface: `/verify-email` e `/reset-password` leem `#token=`, aceitam só `^[0-9A-F]{64}$` em um fragmento exatamente `#token=<token>`, preenchem o campo e removem o fragmento pelo roteador (`navigate({ hash: '' }, { replace: true })`, preservando `idx` e `key` do `history.state`). Nada é enviado até a pessoa clicar.
- Reenvio da verificação só em `/verify-email`: mesma mensagem em todos os casos, botão desabilitado durante o pedido e por 60 s depois de qualquer resposta do servidor (`200` ou `429`), não depois de falha de rede; a contagem não é região ativa. O atalho do login para `403` continua um link simples.
- [ADR-0011](../../decisions/ADR-0011-email-links-token-in-fragment.md) e seu índice, as capabilities `authentication-and-users` e `web-interface`, o guia `running-locally.md` (com o aviso do rastreamento de cliques) e o `README.md` da raiz (Current Scope).

**Validação final:** `dotnet test` com 512 testes (459 existentes + 53 novos) em Debug e em Release, sem avisos de compilação, e governança documental dentro da suíte; `dotnet list package --vulnerable --include-transitive` sem pacote vulnerável; web com 823 testes (769 existentes + 54 novos), `lint`, `format:check` e `build` limpos; `api:types` sem deriva; CI verde no PR (`build` e `web`) e na `main` depois do merge.

**Prova por mutação:** 45 mutantes cobrindo cada invariante e cada regra nova da Verification Matrix (43 na primeira rodada e 2 acrescentados depois, sobre o desabilitar do botão na espera e durante o pedido). Quatro sobreviveram na primeira rodada: três eram teste fraco e foram corrigidos (`w-token-to-title`, que só olhava o título final e agora espia a escrita em `Document.prototype.title`; `w-resend-no-enter-guard` e `w-resend-no-single-flight`, mascarados pelo botão desabilitado e agora exercitados por `submit` direto do formulário) e passaram a morrer; o quarto (`b-web-cors-compared-case-sensitive`) era equivalente, porque os dois lados da comparação com o CORS já saem normalizados, e foi eliminado trocando a comparação para `StringComparison.Ordinal`. Resultado final: 44 mortos por teste e 1 equivalente eliminado no código.

**Verificação manual** (banco descartável, API em `Development`, SMTP local de captura em loopback, Vite local): cadastro e captura do e-mail (texto simples, acentos e link íntegros, token em linha própria); abrir o link em uma aba nova preencheu os 64 caracteres, tirou o fragmento do endereço, manteve `idx: 0` e `key` no `history.state`, não fez nenhuma chamada à API antes do clique, não gravou o token em armazenamento nem em URL de recurso, e `POST /auth/verify-email` só saiu depois do clique e respondeu `200`; "esqueci a senha" seguiu o mesmo caminho até definir a nova senha; em uma segunda conta não verificada, "Reenviar e-mail" mostrou a mensagem, desabilitou o botão com a contagem sem `role` e, com Enter no campo durante a espera, não enviou nada (um pedido, um e-mail novo). Os processos iniciados foram encerrados e o banco de teste removido; o `keytography.db` do usuário não foi tocado. **Pendente do usuário:** conferir, com o provedor real do `024`, que o rastreamento de cliques está desativado e que o link chega íntegro; o agente não o fez e este registro não o afirma.

**Limitações aceitas:** as da seção `Known Limitations`, em especial: o token fica visível no campo até a confirmação, a espera de 60 s é só da interface (recarregar a página a reinicia), o reenvio só existe em `/verify-email` e provedores SMTP que reescrevem links (rastreamento de cliques) passam o destino, com o fragmento, pelo servidor deles; o guia `running-locally.md` e o `026` dizem para desativá-lo.

**Fora do escopo, observado:** a tela "Esqueci minha senha" e o aviso "Conta criada" ainda falam em "token", o que continua correto porque o e-mail traz o token em texto. O `026` (implantação) segue em `backlog`, com a tarefa de documentar SPF, DKIM, DMARC e o rastreamento de cliques.
