---
id: keytography-024
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: high
sequence: 25
depends_on: [keytography-023]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
decision_records: []
validation:
  - "dotnet test (testes novos de envio, fila, falha, reenvio, teto por conta, validação do endereço e da configuração de Production; governança documental) em Debug e em Release, sem avisos"
  - "dotnet list package --vulnerable --include-transitive (sem vulnerabilidade conhecida no MailKit e em suas dependências)"
  - "npm run api:types e demais verificações de web/ (o contrato muda)"
  - "provas por mutação de cada invariante, registradas na Verification Matrix"
  - "verificação manual: entrega por SMTP local de captura e, com as credenciais do próprio usuário (definidas por ele no terminal dele), por um provedor real"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/decisions/README.md
  - docs/reference/openapi.json
  - web/src/api/schema.d.ts
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Envio real de e-mail de verificação e de redefinição de senha

## Objective

Entregar por e-mail o token de verificação e o de redefinição de senha, com um remetente SMTP por trás de `IEmailSender`, sem vazar token em log, sem depender do provedor para responder à requisição e sem abrir um canal para descobrir quais e-mails têm conta.

## Context

Hoje o único `IEmailSender` é o `LoggingEmailSender`, que grava o **token inteiro** no log em nível `Information`: em produção isso vazaria credenciais de acesso à conta. O envio é aguardado **dentro** da requisição, depois do `SaveChanges`: com SMTP real, `forgot-password` passaria a demorar mais quando o e-mail existe, o que anularia a resposta idêntica que a capability promete. Não há reenvio da verificação: quem perde o e-mail fica com a conta travada. O limitador do `023` (concluído) já contém por endereço o volume de `register` e `forgot-password`; este plano o estende ao reenvio.

Decidido no planejamento (2026-12-30): SMTP com **MailKit** (dependência nova, aprovada nesse momento; funciona com qualquer provedor), envio em segundo plano com política de falha registrada em um ADR (`ADR-0010`, escrito na entrega), e e-mail em texto simples com o token como hoje (o link com o token vem no `025`). O token continua em texto puro no banco (limitação já conhecida; o hash dos tokens é uma proposta futura, não deste plano).

Estado do código confirmado na revisão de 2027-01-01 (contra a `main` em `7ceb55e`):

- `register` e `forgot-password` aguardam `IEmailSender.SendAsync` dentro da requisição; o `IEmailSender` está registrado como `Scoped` (`Program.cs`).
- `UserToken` não tem data de criação (`Id`, `UserId`, `Purpose`, `Token`, `ExpiresAt`, `UsedAt`); a validade é de 24 h para a verificação e de 1 h para a redefinição.
- `forgot-password` cria um token novo a cada chamada **sem** invalidar os anteriores (vários podem valer ao mesmo tempo); o `change-password` invalida os de redefinição com um `ExecuteUpdate` de `UsedAt` dentro da sua transação.
- O cadastro só valida `login` não vazio, `email.Contains('@')` e senha de 8 caracteres ou mais: um endereço com quebra de linha, espaço ou milhares de caracteres é aceito com `201`.
- As migrações são aplicadas ao subir, inclusive em `Production`.
- Em MailKit, `SecureSocketOptions.StartTls` falha se o servidor não oferece TLS, enquanto `StartTlsWhenAvailable` e `Auto` seguem sem criptografia; a validação do certificado é estrita por padrão. Mensagens de exceção do MailKit podem trazer a resposta do servidor (que costuma incluir o endereço), e o `ProtocolLogger` registra credenciais e corpo.

Toca autenticação e estado compartilhado: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Costura de envio (`IEmailOutbox`).** Os endpoints deixam de chamar `IEmailSender` e passam a chamar `IEmailOutbox.Enqueue(EmailMessage)`, que **não espera e não lança** (devolve se aceitou). `IEmailSender` passa a ser só o transporte usado pelo consumidor da fila. `IEmailOutbox` e `EmailMessage` ficam em `Domain`; a fila e o serviço, em `Infrastructure`. A fila e o transporte são `Singleton`.
- **`SmtpEmailSender`** (MailKit) atrás de `IEmailSender`, sobre uma costura própria de transporte (`ISmtpTransport`, para testar sem rede). Uma conexão nova por mensagem, com `Timeout` explícito por tentativa (30 s), sem `ProtocolLogger` em hipótese alguma e com a validação de certificado do MailKit sem nenhum desvio.
- **Configuração:** `Email:Provider` (`Log` ou `Smtp`; qualquer outro valor falha ao subir em todos os ambientes), `Email:Smtp:Host`, `Port`, `Security` (`StartTls` ou `SslOnConnect`; `None` só fora de `Production`, só com `Host` de loopback e sem `Username`, para um SMTP local de captura), `Username`, `Password`, e `Email:From:Address` e `Name`. `Email:Smtp:Password` só vem de segredo ou variável de ambiente (`Email__Smtp__Password`). Nenhum valor aceito além de `StartTls` e `SslOnConnect` em `Production` (nunca `Auto`, `StartTlsWhenAvailable` nem `None`).
- **`Production` exige `Smtp`** e recusa a subida (`ProductionConfigurationValidator`, mesmo padrão do `022`: cada regra nomeia a chave, nunca o valor, e uma exceção dentro da regra conta como falha): `Email:Provider` igual a `Smtp`; `Host` não vazio; `Port` de 1 a 65535; `Security` em `StartTls` ou `SslOnConnect`; `Username` e `Password` presentes; `From:Address` válido pelo mesmo validador de endereço do cadastro; `From:Name` sem caractere de controle e com até 100 caracteres. `Development` mantém `Log` como padrão.
- **Envio fora da requisição:** fila em memória limitada (200 mensagens, constante), um único consumidor em segundo plano (`BackgroundService`), até **4 tentativas** com esperas de 10 s, 60 s e 5 min, e descarte com registro quando a fila está cheia. Falha **permanente** (resposta `5xx` do servidor, inclusive autenticação e destinatário recusados) não repete; rede, tempo esgotado e `4xx` repetem. Ao desligar, o serviço tenta esvaziar a fila por até 10 s. Os valores vão como constantes no código e no `ADR-0010`. `register`, `forgot-password` e o reenvio respondem sem esperar o provedor.
- **Registro sem vazamento:** falhas registram apenas o tipo da exceção, um identificador interno da mensagem (`Guid` gerado ao enfileirar) e o número da tentativa; nunca `Message`, `ToString()` nem `StackTrace` de exceção do MailKit, nem endereço, token, senha SMTP ou corpo.
- **Endereço estrito.** Um validador único (`EmailAddressValidator`) vale no `register` e no remetente: um único endereço, sem nome de exibição, até 254 caracteres, exatamente um `@` com parte local e domínio não vazios, domínio com ponto, sem espaço nem caractere de controle e sem `<`, `>`, `,`, `;`, `"`, parênteses. O `register` responde `400` no campo `email` (mesmo formato de `ValidationProblem` de hoje) e o remetente confere de novo (`MailboxAddress.TryParse` que devolve exatamente a string gravada) e recusa o que falhar, registrando só o identificador interno.
- **`UserToken.CreatedAt` + migração.** Coluna nova obrigatória `CreatedAt` e índice em `(UserId, Purpose, CreatedAt)`. Linhas antigas recebem `ExpiresAt` menos o prazo da finalidade (24 h na verificação, 1 h na redefinição). Toda criação de token passa a preencher `CreatedAt`.
- **Emissão de token única** (`CreateToken` + teto), usada por `register`, `forgot-password` e reenvio, dentro de uma transação que **toma o lock de escrita do SQLite antes de ler** (transação imediata; a implementação confirma o mecanismo e o teste concorrente o prova). Passos: conta os tokens da conta e da finalidade criados na última hora; se já há 6 ou mais, **não cria token, não invalida nada e não enfileira** (supressão silenciosa); senão, no reenvio invalida os tokens de verificação anteriores ainda não usados (`UsedAt`) e insere o novo; depois de confirmar a transação, enfileira. O `register` cria sempre o primeiro token (conta nova) e ele conta para o teto.
- **`POST /auth/resend-verification`** (anônimo, corpo `{ email }`): para conta existente e ainda não verificada emite um token novo nas condições acima e enfileira; para qualquer outro caso não faz nada. A resposta é **idêntica em todos os casos** (`200` com a mensagem "Se houver uma conta aguardando confirmação, enviamos um novo e-mail." — mensagem própria, não a do `forgot-password`, que fala em "token de redefinição"). Contrato e tipos regenerados (ADR-0004).
- **Limite de tentativas do reenvio:** duas políticas novas no limitador do `023`, `ResendVerification` (por endereço, 5 em 1 h) e `ResendVerificationIdentifier` (por endereço + e-mail, 3 em 1 h), com os mesmos valores do `forgot-password`; tocam `RateLimitingOptions`, as constantes de política, a política nomeada do nível 1, `RateLimitSettings.PolicyNames`, o teste dos padrões, e as tabelas do guia e da capability. `429` e `Retry-After` como nos demais endpoints.
- **Teto de envios por conta:** no máximo **6** e-mails por hora por conta para cada finalidade, contados nos `UserTokens` (sobrevive ao reinício). É deliberadamente **maior** que o limite por endereço + e-mail do `023` (3 por hora): um único endereço de origem não esgota a cota da vítima (ver `Known Limitations`).
- **Textos em `pt-BR`**, só texto simples, com texto fixo, o prazo de validade e o token (assuntos de hoje mantidos; nenhum dado do usuário em cabeçalho; destinatário sempre o endereço **gravado** da conta, nunca o do corpo da requisição).
- **O remetente de log** continua só para `Development`; nada a mudar nele além de sair do registro de `Production` (a subida já o recusa).
- **Testes existentes afetados:** a fábrica de testes substitui `IEmailOutbox` por uma implementação que entrega **na hora** ao `FakeEmailSender` (mantém o `AuthTestHelper` e os cerca de 17 usos síncronos de `SentEmails`); os testes da fila e do invariante 2 usam a fila real com um transporte lento ou que falha; o teste do `022` que forçava um `500` com `ThrowingEmailSender` no `register` ganha outro gatilho.
- **Dependência:** `MailKit` fixado na versão mais recente da série 5.x na hora da implementação (hoje 5.2.1), no `csproj` de `Infrastructure`, com `dotnet list package --vulnerable --include-transitive` limpo; a versão vai para o `ADR-0010` e para o Stack do `README.md`.
- `ADR-0010`, índice de ADRs e capability. Provas por mutação na `Verification Matrix`.

## Out Of Scope

- E-mail em HTML, link com o token e tela de reenviar (`025`).
- E-mail de aviso de troca de senha (limitação aceita do ADR-0008; candidata a plano próprio).
- Tratamento de devolução (bounce), webhooks do provedor, fila persistente em disco, vários idiomas.
- Configurar SPF, DKIM e DMARC (DNS do usuário; o guia de implantação os documenta no `026`).
- Hash dos tokens no banco; mudar prazo ou formato dos tokens.
- Invalidar tokens de redefinição anteriores no `forgot-password` (comportamento de hoje, registrado em `Known Limitations`).
- SMTP sem autenticação em `Production` (relay aberto) e suporte a endereço com caracteres não ASCII além do que o servidor aceitar.

## Approval

Aprovado pelo usuário em 2027-01-01, depois da revisão do plano contra o código atual: "Concordo com as recomendações, pode atualizar o plano para ajustarmos os detalhes e então suba o PR documental". As decisões e os ajustes aprovados: (1) teto por conta e finalidade de **6** e-mails por hora (acima do limite por endereço + e-mail do `023`, para um único endereço não esgotar a cota da vítima), com o atraso por ataque distribuído registrado como limitação aceita; (2) endereço validado de forma estrita no `register` (`400` no campo `email`) e de novo no remetente; (3) coluna `CreatedAt` em `UserToken` por migração, com preenchimento das linhas antigas; (4) `Username` e `Password` SMTP obrigatórios em `Production`; (5) `forgot-password` continua sem invalidar tokens de redefinição anteriores (invariante 5 restrito à verificação); a costura `IEmailOutbox` com `IEmailSender` só como transporte e a adaptação dos testes existentes; o registro sem vazamento (nunca a mensagem da exceção nem `ProtocolLogger`) e a retirada da cláusula inalcançável do remetente de log; a política de falha concreta (fila de 200, 4 tentativas com 10 s, 60 s e 5 min, tempo por tentativa de 30 s, falha permanente sem repetir, descarte de 10 s ao desligar); o teto contado por tokens (inclusive o do cadastro) e sem criar token nem enfileirar acima dele; o reenvio concorrente serializado pelo lock de escrita do SQLite, com teste concorrente e prova por mutação; as políticas `ResendVerification` e `ResendVerificationIdentifier` no limitador do `023`; mensagem própria do reenvio e critério de aceite de respostas idênticas **dentro de cada endpoint**; a validação de `Production` por regra, sem valor na mensagem de erro; `MailKit` fixado com verificação de vulnerabilidades; e a verificação manual com provedor real feita com credenciais que o próprio usuário define no terminal dele. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização da capability de `authorized_capabilities`; o texto final dessas seções é revisado pelo usuário no PR que ativa o plano. Dois pontos de redação **novos desta revisão** ficam explícitos para essa leitura no PR: (a) o reenvio toma o lock de escrita **antes** de contar (em vez de o `ExecuteUpdate` de invalidação ser a primeira instrução), porque invalidar antes de conferir o teto deixaria a conta sem nenhum token válido quando o envio fosse suprimido; (b) `Security=None` só fora de `Production`, só em `Host` de loopback e sem `Username`, para permitir o SMTP local de captura da verificação manual. Esta mudança toca autenticação e estado compartilhado: a aprovação humana explícita exigida pelo `AGENTS.md` é a deste registro.

## Acceptance Criteria

- Com `Email:Provider=Smtp`, registrar uma conta e pedir `forgot-password` para uma conta existente entregam ao transporte uma mensagem para o endereço gravado, com o assunto de hoje, o prazo de validade e o token no corpo.
- Em `Production`, `Email:Provider=Log` (ou ausente), `Security` fora de `StartTls` e `SslOnConnect`, `Host`, `Port`, `Username`, `Password` ou `From:Address` ausente ou inválido fazem a API falhar ao subir, sem imprimir valor de configuração; um `Email:Provider` fora de `Log` e `Smtp` falha em qualquer ambiente.
- O tempo e o corpo da resposta de `register`, `forgot-password` e `resend-verification` não mudam quando o SMTP está lento, fora do ar ou recusando: a requisição responde sem esperar o envio.
- Para cada um dos dois endpoints, `forgot-password` e `resend-verification`, a resposta (status, corpo e cabeçalhos) é idêntica para conta existente, inexistente, já verificada e acima do teto.
- Acima de 6 e-mails por hora por conta e finalidade, nenhum sétimo token é criado nem e-mail sai, nenhum token anterior é invalidado e a resposta não muda; a contagem sobrevive a um reinício.
- Reenviar a verificação invalida os tokens de verificação anteriores ainda não usados; só o último confirma o e-mail; dois reenvios simultâneos terminam com exatamente um token válido.
- `POST /auth/resend-verification` acima do limite responde `429` com `Retry-After`, como os demais endpoints limitados.
- Nenhum log em `Production` contém o token, a senha SMTP, o corpo da mensagem, o endereço do destinatário nem o texto de uma exceção do MailKit.
- `POST /auth/register` com endereço com quebra de linha, espaço, mais de 254 caracteres, sem `@` ou com lista de destinatários responde `400` no campo `email`; um endereço gravado que não passa no validador do remetente não produz mensagem.
- Falha de envio não desfaz o cadastro nem a emissão do token: a conta existe e o reenvio resolve; o `register` nunca responde `500` por causa do envio.
- Em `Development`, o fluxo com `Log` continua como hoje; `openapi.json` e `schema.d.ts` incluem o endpoint novo e o `400` do `register`, sem drift.
- A migração preenche `CreatedAt` das linhas antigas e é aplicada a um banco existente sem perder tokens.
- O `README.md` da raiz reflete o estado real (envio de e-mail, configuração `Email:*` e MailKit no Stack).
- Os 296 testes de backend e os 769 da interface continuam passando; o CI permanece verde.

## Validation

- `dotnet test` em Debug e em Release, sem avisos; `dotnet test --filter "FullyQualifiedName~DocumentationGovernance|FullyQualifiedName~BranchNaming"`; `npm run api:types` e demais verificações de `web/` (o contrato muda).
- `dotnet list package --vulnerable --include-transitive` sem vulnerabilidade conhecida.
- Provas por mutação de cada invariante e de cada regra nova da `Verification Matrix`, com o resultado no `Outcome`.
- Verificação manual com banco descartável: com um SMTP local de captura (por exemplo, Mailpit, em loopback) ver o e-mail de cadastro, o de redefinição e o do reenvio; e, **com credenciais definidas pelo próprio usuário no terminal dele** (`Email__Smtp__Password` e demais `Email__*`; o agente não pede, não digita nem vê a credencial), uma entrega por um provedor real (a conferência de caixa de entrada e de SPF, DKIM e DMARC é do usuário). O resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Token só no corpo do e-mail:** em `Production` ele nunca aparece em log, exceção registrada, métrica nem resposta da API.
2. **Resposta independe da entrega:** estado, corpo e tempo das respostas não dependem de o envio ter sido tentado, ter falhado ou estar lento; `Enqueue` não espera nem lança.
3. **Sem enumeração:** em cada um dos dois endpoints (`forgot-password` e `resend-verification`), a resposta é indistinguível para conta existente, inexistente, verificada ou acima do teto.
4. **Destino é o endereço gravado:** a mensagem nunca vai para um endereço que veio do corpo da requisição de uma conta existente (inclusive em outra caixa de letras).
5. **Um token de verificação ativo após o reenvio:** depois de reenviar, só o token de verificação mais novo vale; reenviar duas vezes ao mesmo tempo termina com exatamente um válido. (A redefinição não entra: ver `Known Limitations`.)
6. **Teto por conta sobrevive ao reinício e não destrói o token válido:** é contado nos `UserTokens` (`CreatedAt`), não na memória; acima dele nenhum token é criado, invalidado nem enfileirado.
7. **TLS sempre:** nenhuma configuração de `Production` envia credencial ou token sem TLS validado; a validação de certificado não é desligável.
8. **Nada do usuário em cabeçalho e destinatário estrito:** assunto, remetente e destinatário não contêm texto controlado por quem chama, exceto o endereço gravado, que precisa ser um único endereço válido.
9. **Fila limitada:** nunca cresce sem limite; cheia, descarta com registro sem dado sensível.

Modos de falha:

- **SMTP fora do ar, lento ou recusando (autenticação, limite do provedor):** tempo de 30 s por tentativa e até 4 tentativas com espera crescente; falha permanente não repete; depois do limite a mensagem é descartada com registro. A conta e o token continuam válidos e o reenvio resolve.
- **Reinício com a fila cheia ou com mensagens pendentes:** as mensagens pendentes se perdem; o usuário pede o reenvio (`Known Limitations`).
- **Entrega duplicada por nova tentativa:** pode acontecer; o token é o mesmo e vale uma vez, sem efeito colateral.
- **Desligamento no meio do envio:** o serviço tenta esvaziar a fila por até 10 s e termina.
- **Reenvio concorrente, duplo clique ou duas abas:** resolvido por transação que toma o lock de escrita antes de contar; sem token órfão válido e sem passar do teto por corrida.
- **Reenvio acima do teto:** suprimido sem invalidar o token válido que o usuário ainda tem.
- **Endereço hostil** (CRLF, muito longo, lista de destinatários, Unicode equivalente): recusado no cadastro (`400`) e, se já estiver gravado, recusado no remetente antes de virar mensagem, com registro só do identificador interno.
- **Relógio:** validade e teto por hora usam o relógio do servidor; uma volta do relógio pode contar a janela errada, sem expor dados.
- **Exceção no consumidor da fila:** é capturada e registrada só com tipo, identificador e tentativa; o serviço continua consumindo.
- **Segredo SMTP trocado:** vale na próxima subida; nada é guardado no banco.
- **Migração em banco existente:** linhas antigas recebem `CreatedAt` derivado de `ExpiresAt`; se a migração falhar, a API não sobe (como as anteriores).

## Known Limitations

Aprovadas no `Approval` ao ativar o plano.

- Fila em memória: um reinício perde as mensagens pendentes.
- Os tokens continuam em texto puro no banco; quem lê o banco lê os tokens ainda válidos.
- `register` ainda responde `409` quando o login ou o e-mail já existe (revela a existência; fora do escopo, limitação anterior).
- Resta uma diferença de milissegundos entre `forgot-password` (e `resend-verification`) de conta existente e inexistente (a gravação do token); o envio não entra nela.
- **Atraso por ataque distribuído:** o teto de 6 por hora por conta é maior que o limite de 3 por hora por endereço + e-mail, então um único endereço não o esgota; quem controla dois ou mais endereços de origem ainda pode silenciar os e-mails de uma conta por até 1 hora (nunca destrói o token válido, e a pessoa pode tentar de novo depois).
- Entregas que falham gastam a cota do teto (a contagem é de tokens, não de e-mails entregues).
- O teto não cobre o envio do `register` em si (um e-mail novo recebe um; o token do cadastro conta como o primeiro da verificação) e não diferencia contas do mesmo domínio.
- `forgot-password` não invalida tokens de redefinição anteriores: até o teto de tokens de redefinição da última hora podem valer ao mesmo tempo (cada um vale 1 h). Fechar isso é plano próprio.
- Endereços já gravados que não passam no novo validador (criados antes deste plano) nunca recebem e-mail; o reenvio é sem efeito para eles.
- Endereços com caracteres não ASCII só são entregues se o servidor SMTP aceitar `SMTPUTF8`.
- Não há aviso por e-mail de troca de senha nem tratamento de devolução.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Envio com o conteúdo esperado | teste com transporte falso: destinatário, assunto, prazo e token | trocar o destinatário pelo do corpo: falha |
| 1: token fora do log | teste com provedor de log capturando mensagens, em `Production`, inclusive nas falhas (exceção com token, endereço e senha na `Message`) | logar a `Message` da exceção ou o token numa falha: falha |
| 2: resposta independente do envio | teste com transporte bloqueado num `TaskCompletionSource` que nunca termina, e com transporte que falha e que lança: a resposta volta igual e sem esperar | aguardar o envio na requisição: a resposta não volta, falha |
| 3: sem enumeração | teste comparando as respostas dos quatro casos, em cada um dos dois endpoints | responder diferente para o caso "conta existe": falha |
| 4: destino gravado | teste com e-mail em outra caixa de letras | usar o endereço do corpo: falha |
| 5: um token de verificação ativo | teste de reenvio sequencial e concorrente (N pedidos paralelos) | não invalidar os anteriores, ou tomar o lock depois da contagem: dois válidos ou erro, falha |
| 6: teto por conta | teste com 6 e 7 pedidos, com reinício simulado entre eles, e conferindo que o token válido anterior continua válido acima do teto | contar em memória: o reinício zera; invalidar antes de contar: o token válido morre, falha |
| 7: TLS e `Production` | testes de inicialização para cada regra de `Email:*` (provedor, host, porta, segurança, credenciais, remetente, nome) e para `Security=None` fora das condições | remover cada regra: passa a subir, falha |
| 8: cabeçalhos e destinatário | teste com endereço e nome hostis no remetente; `register` com cada endereço hostil da lista | aceitar CRLF, espaço ou endereço longo: falha |
| 9: fila limitada | teste com fila cheia (descarta e registra sem dado sensível) | fila sem limite: falha |
| Política de falha | teste com transporte que falha N vezes: tentativas, esperas (relógio falso), falha permanente sem repetir, desligamento com limite de 10 s | repetir falha permanente ou não limitar as tentativas: falha |
| Falha de envio não desfaz o cadastro | teste de registro com transporte que lança | propagar a exceção para a requisição: `500`, falha |
| Limite do reenvio | teste de `429` e `Retry-After` nas duas políticas novas e do padrão em `RateLimitSettings` | esquecer de registrar a política: o endpoint fica sem limite, falha |
| Migração de `CreatedAt` | teste com banco no esquema anterior e tokens antigos | não preencher as linhas antigas: o teto não as vê, falha |
| Contrato | `api:types` e teste de drift | esquecer de regenerar: falha |
| Dependência | `dotnet list package --vulnerable --include-transitive` | não se aplica |
| Entrega real | verificação manual | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: envio por SMTP, fila e política de falha, reenvio da verificação, teto por conta, validação estrita do e-mail no cadastro, as políticas novas do limitador e as limitações.
- `docs/decisions/` e `docs/decisions/README.md`: `ADR-0010` (entrega de e-mail em segundo plano, política de falha e versão do MailKit) e entrada no índice.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerados com `POST /auth/resend-verification` e o `400` do `register`.
- `README.md` (raiz): Current Scope, Stack (MailKit) e a observação de que em desenvolvimento o e-mail continua só no log.
- `docs/guides/running-locally.md`: como usar `Log` ou um SMTP local de captura, a tabela de configuração `Email:*` e as tabelas do limitador com as duas políticas novas.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2027-01-01 pelo [PR #72](https://github.com/0tter-Dev/Keytography/pull/72), aprovado e mergeado pelo usuário na `main` com squash (`1bbdfb0`). Commit da branch: `d256930`. O plano foi revisado e ativado no [PR #71](https://github.com/0tter-Dev/Keytography/pull/71) e implementado no PR #72.

**Impacto de versão:** `minor`, como previsto (endpoint `POST /auth/resend-verification`, `400` novo no `register`, configuração `Email:*` e duas políticas de limite novas, coluna `UserToken.CreatedAt` por migração e a dependência MailKit; nada removido nem renomeado no contrato).

**Entregue:**

- Costura `IEmailOutbox.Enqueue` (não espera e não lança) sobre `IEmailSender`, que passa a ser só o transporte. Fila em memória de 200 mensagens, um consumidor em segundo plano, 4 tentativas com esperas de 10 s, 60 s e 5 min, 30 s por tentativa, falha permanente (`5xx`, autenticação, destinatário ou configuração inválidos) sem repetir, descarte com registro quando a fila enche e esvaziamento de até 10 s ao desligar ([ADR-0010](../../decisions/ADR-0010-background-email-delivery.md)).
- `SmtpEmailSender` com MailKit 5.2.1 atrás de `ISmtpTransport`: uma conexão por mensagem, validação de certificado sem desvio, sem `ProtocolLogger`, e o registro só com tipo da exceção, identificador interno e tentativa.
- `EmailAddressValidator` estrito, usado no `register` (`400` no campo `email`) e de novo no remetente.
- `EmailTokenIssuer`: emissão única de token para `register`, `forgot-password` e reenvio, com teto de 6 por hora por conta e finalidade contado no banco (`UserToken.CreatedAt` e índice `(UserId, Purpose, CreatedAt)`, migração com preenchimento das linhas antigas), lock de escrita do SQLite tomado antes da contagem e supressão silenciosa acima do teto.
- `POST /auth/resend-verification` com resposta idêntica em todos os casos e as políticas `ResendVerification` e `ResendVerificationIdentifier` no limitador do `023`.
- Configuração `Email:*` validada ao subir: `Provider` desconhecido falha em qualquer ambiente, `Production` exige `Smtp` com Host, Port, Security (`StartTls` ou `SslOnConnect`), credenciais, remetente e nome válidos, sem nunca imprimir valor; `Security=None` só fora de `Production`, em loopback e sem credenciais.
- Contrato (`openapi.json`, `schema.d.ts`), README, capability de autenticação, guia local e índice de ADRs atualizados.

**Validação final:** `dotnet test` com 459 testes (296 existentes + 163 novos) em Debug e Release, sem avisos de compilação, e governança dentro da suíte; web com 769 testes, `lint`, `format:check`, `tsc -b` e `api:types` sem deriva; CI verde no PR e na `main` depois do merge. Prova por mutação: 37 de 38 mutantes mortos, cobrindo cada invariante e cada regra de `Email:*` da Verification Matrix, inclusive o lock tomado depois da contagem e a invalidação antes da contagem. O sobrevivente (`sender-no-equality-check`, a conferência `MailboxAddress.TryParse` do remetente) é equivalente: um teste temporário com 3 milhões de cadeias em duas rodadas não achou endereço aceito pelo validador que o MailKit reescreva ou recuse, então a conferência ficou como defesa em profundidade.

**Verificação manual** (banco descartável, SMTP local de captura em loopback, `Security=None`): os três e-mails (cadastro, redefinição e reenvio) chegaram para o endereço gravado, com assunto, prazo e token; o token antigo do reenvio passou a `400` e o novo a `200`; endereço hostil no `register` deu `400` no campo `email`; o reenvio deu `429` na quarta tentativa, pelo limite do endpoint; com o SMTP parado, `register` respondeu `201` em 0,11 s e `forgot-password` `200` em 5 ms, com um único registro de falha (tipo da exceção, identificador e tentativa) e nenhum token, endereço ou senha no log. **Pendente do usuário:** a entrega por um provedor real, com as credenciais que ele define no terminal dele, e a conferência de caixa de entrada, SPF, DKIM e DMARC; o agente não a realizou e este registro não a afirma.

**Achado na verificação:** `dotnet list package --vulnerable --include-transitive` acusou `Microsoft.Bcl.Cryptography` 10.0.2 (GHSA-jhxf-6qff-p2jg, `NU1903`, severidade alta, negação de serviço), que **já estava na `main`** pela cadeia do JWT (`JwtBearer`, `Microsoft.IdentityModel.Tokens`) e não vem do MailKit, cujo conjunto de pacotes saiu limpo. Corrigido à parte, sem plano, no [PR #73](https://github.com/0tter-Dev/Keytography/pull/73) (`7face3e`), com referência direta à 10.0.16. A pilha do JWT (`System.IdentityModel.Tokens.Jwt` 8.26.0) não foi atualizada, por tocar autenticação.

**Limitações aceitas:** as da seção `Known Limitations`, em especial: fila em memória (reinício perde as mensagens pendentes), tokens em texto puro no banco, atraso por ataque distribuído com dois ou mais endereços de origem (até 1 hora), entregas que falham gastam a cota do teto e `forgot-password` sem invalidar tokens de redefinição anteriores. O `025` traz o link no e-mail e a tela de reenvio; o `026` documenta SPF, DKIM e DMARC.
