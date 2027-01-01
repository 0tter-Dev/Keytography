---
id: keytography-024
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: high
sequence: 25
depends_on: [keytography-023]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
decision_records: []
validation:
  - "dotnet test (testes novos de envio, fila, falha, reenvio e teto por destinatário; governança documental)"
  - "verificação manual: entrega por SMTP local de captura e, com as credenciais do usuário, por um provedor real"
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

Hoje o único `IEmailSender` é o `LoggingEmailSender`, que grava o **token inteiro** no log em nível `Information`: em produção isso vazaria credenciais de acesso à conta. O envio é aguardado **dentro** da requisição, depois do `SaveChanges`: com SMTP real, `forgot-password` passaria a demorar mais quando o e-mail existe, o que anularia a resposta idêntica que a capability promete. Não há reenvio da verificação: quem perde o e-mail fica com a conta travada. Depende do `023` (limite por endereço) para que `register` e `forgot-password` não virem uma forma de mandar e-mail em volume a terceiros.

Decidido no planejamento (2026-12-30): SMTP com **MailKit** (dependência nova, aprovada nesse momento; funciona com qualquer provedor), envio em segundo plano com política de falha registrada em um ADR (`ADR-0010`, escrito neste PR), e e-mail em texto simples com o token como hoje (o link com o token vem no `025`). O token continua em texto puro no banco (limitação já conhecida; o hash dos tokens é uma proposta futura, não deste plano).

Toca autenticação e estado compartilhado: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **`SmtpEmailSender`** (MailKit) atrás de `IEmailSender`, com uma costura própria de transporte (para testar sem rede). Configuração `Email:Provider` (`Log` ou `Smtp`), `Email:Smtp:Host`, `Port`, `Security` (`StartTls` ou `SslOnConnect`), `Username`, `Password` e `Email:From:Address` e `Name`. A senha SMTP só vem de segredo ou variável de ambiente.
- **`Production` exige `Smtp`** (o remetente de log é recusado ao subir), com TLS obrigatório, validação de certificado nunca desligável e configuração completa; `Development` mantém `Log` como padrão.
- **Envio fora da requisição:** fila em memória, limitada, consumida por um serviço em segundo plano com novas tentativas e espera crescente; `register`, `forgot-password` e o reenvio respondem sem esperar o provedor. A fila cheia descarta a mensagem nova, registrando o fato sem endereço nem token.
- **`POST /auth/resend-verification`** (anônimo, corpo `{ email }`): para conta existente e ainda não verificada, emite um token novo, invalida os anteriores não usados (pelo mesmo mecanismo que o `change-password` usa para os links de redefinição) e enfileira o envio; para qualquer outro caso não faz nada. A resposta é **a mesma que `forgot-password` dá hoje**, em todos os casos. Contrato e tipos regenerados (ADR-0004). **Limite de tentativas:** o endpoint entra no limitador do `023` como política anônima por endereço + e-mail (mesmos valores do `forgot-password`), com `429` e `Retry-After`; o teto de envios por conta e por hora (abaixo) é outro controle e continua valendo.
- **Teto de envios por destinatário:** no máximo 3 e-mails por hora por conta para cada finalidade, contados pelos `UserTokens` já gravados (sobrevive ao reinício); acima do teto o envio é suprimido **em silêncio**, com a resposta de sempre.
- **Textos em `pt-BR`**, só texto simples, com texto fixo, o prazo de validade e o token (nenhum dado do usuário em cabeçalho; destinatário sempre o endereço **gravado** da conta, nunca o do corpo da requisição).
- **Segredos fora do log:** o remetente de log deixa de gravar o token quando `Production`; falhas de envio registram categoria e identificador interno, jamais endereço, token, senha SMTP nem corpo.
- `ADR-0010`, índice de ADRs e capability. Provas por mutação na `Verification Matrix`.

## Out Of Scope

- E-mail em HTML, link com o token e tela de reenviar (`025`).
- E-mail de aviso de troca de senha (limitação aceita do ADR-0008; candidata a plano próprio).
- Tratamento de devolução (bounce), webhooks do provedor, fila persistente em disco, vários idiomas.
- Configurar SPF, DKIM e DMARC (DNS do usuário; o guia de implantação os documenta no `026`).
- Hash dos tokens no banco; mudar prazo ou formato dos tokens.

## Approval

## Acceptance Criteria

- Com `Email:Provider=Smtp`, registrar uma conta e pedir `forgot-password` para uma conta existente entregam ao transporte uma mensagem para o endereço gravado, com o assunto de hoje e o token no corpo.
- Em `Production`, `Email:Provider=Log`, TLS desligado ou configuração SMTP incompleta fazem a API falhar ao subir, sem imprimir segredo.
- O tempo e o corpo da resposta de `register`, `forgot-password` e `resend-verification` não mudam quando o SMTP está lento, fora do ar ou recusando: a requisição responde sem esperar o envio.
- `forgot-password` e `resend-verification` respondem de forma idêntica (status, corpo e cabeçalhos) para conta existente, inexistente, já verificada e acima do teto.
- Acima de 3 e-mails por hora por conta e finalidade, nenhum quarto e-mail sai e a resposta não muda.
- Reenviar a verificação invalida os tokens de verificação anteriores ainda não usados; só o último confirma o e-mail.
- Nenhum log em `Production` contém o token, a senha SMTP, o corpo da mensagem ou o endereço do destinatário.
- Um endereço de destinatário com quebra de linha ou cabeçalho embutido não produz mensagem.
- Falha de envio não desfaz o cadastro nem a emissão do token: a conta existe e o reenvio resolve.
- Em `Development`, o fluxo com `Log` continua como hoje; `openapi.json` e `schema.d.ts` incluem o endpoint novo, sem drift.
- O `README.md` da raiz reflete o estado real (envio de e-mail e configuração `Email:*`).
- O CI permanece verde.

## Validation

- `dotnet test`; `npm run api:types` e demais verificações de `web/` (o contrato muda).
- Verificação manual: com um SMTP local de captura (por exemplo, Mailpit) ver o e-mail de cadastro e o de redefinição; e, **com as credenciais do usuário**, uma entrega por um provedor real (a conferência de caixa de entrada e de SPF, DKIM e DMARC é do usuário). O resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Token só no corpo do e-mail:** em `Production` ele nunca aparece em log, exceção, métrica nem resposta da API.
2. **Resposta independe da entrega:** estado, corpo e tempo das respostas não dependem de o envio ter sido tentado, ter falhado ou estar lento.
3. **Sem enumeração:** `forgot-password` e `resend-verification` são indistinguíveis para conta existente, inexistente, verificada ou acima do teto.
4. **Destino é o endereço gravado:** a mensagem nunca vai para um endereço que veio do corpo da requisição de uma conta existente (inclusive em outra caixa de letras).
5. **Um token ativo por finalidade no reenvio:** depois de reenviar, só o token mais novo de verificação vale; reenviar duas vezes ao mesmo tempo termina com exatamente um válido.
6. **Teto por conta sobrevive ao reinício:** é contado nos `UserTokens`, não na memória.
7. **TLS sempre:** nenhuma configuração de `Production` envia credencial ou token sem TLS validado.
8. **Nada do usuário em cabeçalho:** assunto, remetente e destinatário não contêm texto controlado por quem chama, exceto o endereço gravado e validado.
9. **Fila limitada:** nunca cresce sem limite; cheia, descarta com registro sem dado sensível.

Modos de falha:

- **SMTP fora do ar, lento ou recusando (autenticação, limite do provedor):** novas tentativas com espera crescente e desistência depois de um limite; a conta e o token continuam válidos e o reenvio resolve.
- **Reinício com a fila cheia:** as mensagens pendentes se perdem; o usuário pede o reenvio (`Known Limitations`).
- **Entrega duplicada por nova tentativa:** pode acontecer; o token é o mesmo e vale uma vez, sem efeito colateral.
- **Desligamento no meio do envio:** o serviço tenta esvaziar a fila por um tempo limitado e termina.
- **Reenvio concorrente, duplo clique ou duas abas:** resolvido por transação; sem token órfão válido.
- **Endereço hostil** (CRLF, muito longo, lista de destinatários, Unicode equivalente): recusado antes de virar mensagem; o cadastro não é afetado se o endereço já passou na validação de hoje.
- **Relógio:** validade e teto por hora usam o relógio do servidor; uma volta do relógio pode contar a janela errada, sem expor dados.
- **Exceção no consumidor da fila:** é capturada e registrada sem dado sensível; o serviço continua consumindo.
- **Segredo SMTP trocado:** vale na próxima subida; nada é guardado no banco.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Fila em memória: um reinício perde as mensagens pendentes.
- Os tokens continuam em texto puro no banco; quem lê o banco lê os tokens ainda válidos.
- `register` ainda responde `409` quando o login ou o e-mail já existe (revela a existência; fora do escopo, limitação anterior).
- Resta uma diferença de milissegundos entre `forgot-password` de conta existente e inexistente (a gravação do token); o envio não entra nela.
- O teto por destinatário não cobre `register` (um e-mail novo só recebe um) e não diferencia contas do mesmo domínio.
- Não há aviso por e-mail de troca de senha nem tratamento de devolução.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Envio com o conteúdo esperado | teste com transporte falso: destinatário, assunto e token | trocar o destinatário pelo do corpo: falha |
| 1: token fora do log | teste com provedor de log capturando mensagens, em `Production`, inclusive nas falhas | logar o token numa falha: falha |
| 2: resposta independente do envio | teste com transporte que demora, falha e lança | aguardar o envio na requisição: o tempo e o resultado mudam, falha |
| 3: sem enumeração | teste comparando respostas dos quatro casos | responder diferente para o caso "conta existe": falha |
| 4: destino gravado | teste com e-mail em outra caixa de letras | usar o endereço do corpo: falha |
| 5: um token ativo | teste de reenvio sequencial e concorrente | não invalidar os anteriores: dois válidos, falha |
| 6: teto por conta | teste com 3 e 4 pedidos, com reinício simulado entre eles | contar em memória: o reinício zera, falha |
| 7: TLS e `Production` | testes de inicialização para cada configuração insegura | remover cada regra: passa a subir, falha |
| 8: cabeçalhos | teste com endereço e nome hostis | aceitar CRLF: falha |
| 9: fila limitada | teste com fila cheia | fila sem limite: falha |
| Falha de envio não desfaz o cadastro | teste de registro com transporte que lança | propagar a exceção: `500`, falha |
| Contrato | `api:types` e teste de drift | esquecer de regenerar: falha |
| Entrega real | verificação manual | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: envio por SMTP, fila e política de falha, reenvio da verificação, teto por destinatário e as limitações.
- `docs/decisions/` e `docs/decisions/README.md`: `ADR-0010` (entrega de e-mail em segundo plano e política de falha) e entrada no índice.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerados com `POST /auth/resend-verification`.
- `README.md` (raiz): Current Scope, Stack (MailKit) e a observação de que em desenvolvimento o e-mail continua só no log.
- `docs/guides/running-locally.md`: como usar `Log` ou um SMTP local de captura.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
