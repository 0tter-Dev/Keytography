---
id: keytography-012
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 12
depends_on: [keytography-009]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
  - docs/capabilities/authentication-and-users/README.md
decision_records:
  - docs/decisions/ADR-0001-vault-encryption-and-recovery.md
  - docs/decisions/ADR-0006-backend-managed-sessions.md
  - docs/decisions/ADR-0007-web-client-secret-handling.md
  - docs/decisions/ADR-0008-authenticated-password-change.md
validation:
  - "dotnet build: 0 avisos, 0 erros"
  - "dotnet test: 193 testes passando"
  - "web/: npm test (496 testes), lint, format:check e build sem erros"
  - "verificação manual contra a API local com banco descartável"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/decisions/ADR-0001-vault-encryption-and-recovery.md
  - docs/decisions/ADR-0006-backend-managed-sessions.md
  - docs/decisions/ADR-0008-authenticated-password-change.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/reference/openapi.json
  - docs/STATUS.md
---

# Configurações de conta: perfil, troca de senha autenticada e sair de todos os dispositivos

## Objective

Entregar a tela de configurações de conta com o que envolve segurança: perfil somente-leitura, troca de senha por quem está logado (endpoint novo) e "Sair de todos os dispositivos". As preferências de aparência (tema, cor, avatar e densidade) ficam no [keytography-018](../backlog/keytography-018-web-appearance-preferences.md).

## Context

A API só permite trocar a senha pelo fluxo de "esqueci minha senha" (`keytography-004`), que usa a chave de recuperação do sistema. Quem está logado informa a senha atual, e por isso a DEK pode ser obtida pela cópia do dono, como no login ([ADR-0008](../../decisions/ADR-0008-authenticated-password-change.md)).

O plano foi escrito antes do `keytography-016` e revisado em 2026-12-13 contra o código atual: sessões no banco, DEK em cache por sessão e carimbo de segurança ([ADR-0006](../../decisions/ADR-0006-backend-managed-sessions.md)). A revisão também separou as preferências de aparência no `018`, para o PR sensível ficar pequeno e auditável.

`POST /auth/logout-all` existe desde o `016`, e o cliente web já tem a função que o chama desde o `017`; falta a tela.

Nome de exibição editável e upload de imagem real seguem adiados como evolução futura.

## Scope

**Backend (`authentication-and-users`):**

- `POST /auth/change-password`, autenticado, recebendo senha atual e senha nova; responde `204`.
- Erros de entrada são `400` (`ValidationProblem`) no campo correspondente: senha atual incorreta (`currentPassword`), senha nova com menos de 8 caracteres ou igual à atual (`newPassword`). **Nunca `401` para senha errada** (o cliente trata `401` como sessão inválida, renova, repete a chamada e desconecta o usuário).
- Obtém a DEK pela cópia do dono com a senha atual (não usa a chave de recuperação nem exige DEK em cache) e grava, em uma única transação: nova cópia do dono, hash novo, hash anterior em `UserPasswordHistory`, `SecurityStamp` novo, o mesmo carimbo na sessão atual, revogação das outras sessões (motivo novo `PasswordChange`) e invalidação dos links de redefinição ainda não usados.
- As DEKs das sessões revogadas saem do cache depois da gravação; a da sessão atual permanece.
- A gravação é **condicional** ao carimbo lido antes da verificação da senha e à sessão atual ainda válida: perdida a disputa, nada é gravado e a resposta é `401` se a sessão foi revogada, ou `409` se não foi.
- **Corrida no refresh:** `RefreshAsync` lê a sessão e o usuário em duas consultas; uma troca entre elas revogaria a sessão atual. Passar a ler os dois de forma consistente.
- **Corrida no login:** um login que confere a senha antiga e lê a chave já trocada falha ao decifrar e responde `500` (vale também para o reset). Passar a responder `401`.
- Não há migração de banco (o motivo de revogação é gravado como texto).

**Frontend (`web-interface`):**

- Rota `/settings` protegida, com o item de navegação (hoje desabilitado) ativado.
- Perfil somente-leitura (login, e-mail e perfil de acesso) a partir de `GET /auth/me`.
- Formulário de troca de senha: senha atual, senha nova e confirmação, com `autocomplete="current-password"`/`"new-password"`, envio único (`useSingleFlight`), mutação com `gcTime: 0` e campos limpos depois do sucesso. O sucesso informa que as outras sessões foram encerradas.
- Sem resposta do servidor, a mensagem diz que a senha **pode** ter sido alterada e orienta a sair e entrar com a nova antes de tentar de novo.
- "Sair de todos os dispositivos", com confirmação. Só um `204` conta como confirmado: em qualquer outro caso (inclusive `401`), o logout local acontece e um aviso diz que as outras sessões **podem não ter sido encerradas** (`logoutAllSessions` hoje trata `401` como sucesso, o que só vale para o logout da própria sessão).

## Out Of Scope

- Tema, cor de destaque, avatar e densidade de exibição ([keytography-018](../backlog/keytography-018-web-appearance-preferences.md)); o painel provisório de aparência continua até lá.
- Nome de exibição editável, upload de imagem real e mudança de e-mail.
- Limite de tentativas (rate limiting), aviso por e-mail e rotação do refresh token na troca.
- Mudanças no fluxo de redefinição além do necessário para as corridas (por exemplo, o reset continua sem invalidar outros links pendentes e sem comparar a senha com o histórico).
- Qualquer mudança no esquema de criptografia além do que o ADR-0008 registra.

## Approval

Aprovado pelo usuário em 2026-12-13, depois do merge do [PR #43](https://github.com/0tter-Dev/Keytography/pull/43) e do aviso de que a ativação dependia da aprovação da seção `Invariants And Failure Modes`: "Merge do #43 realizado, vamos à ativação e implementação do `012`". A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização das capabilities de `authorized_capabilities`.

## Acceptance Criteria

- Com a senha atual correta e uma nova válida, a troca funciona sem novo login: a sessão atual continua, e o cofre que estava acessível continua acessível.
- Senha atual incorreta, nova curta ou igual à atual mostram mensagem no campo, sem alterar nada e sem desconectar.
- Depois da troca, a senha antiga não faz login e a nova faz; existe o registro no histórico; as outras sessões caem na chamada seguinte; um link de redefinição emitido antes não funciona.
- A troca funciona depois de um reinício do servidor (sem DEK em cache).
- "Sair de todos os dispositivos" encerra todas as sessões depois de confirmação e, sem confirmação do servidor, avisa que as outras podem continuar abertas.
- O perfil mostra login, e-mail e perfil de acesso, sem edição.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts` descrevem `POST /auth/change-password` e estão regenerados e comitados.
- O `README.md` da raiz reflete o que a interface passa a oferecer.
- O CI (backend e frontend) permanece verde.

## Validation

- `dotnet test` cobrindo o endpoint, a transação, as sessões e as corridas da matriz abaixo.
- `npm test`, `lint` e `build` em `web/`.
- Verificação manual contra a API local com banco descartável: duas sessões em navegadores diferentes, troca de senha, login com a antiga e com a nova, troca depois de reiniciar o servidor, e sair de todos os dispositivos (inclusive com a API parada).
- CI permanece verde.

## Invariants And Failure Modes

*Plano sensível (autenticação, armazenamento de senhas e criptografia): esta seção passa pelo portão de design antes da ativação.*

Invariantes (devem valer sempre):

1. **Nada muda sem a senha atual correta**, verificada antes de qualquer gravação.
2. **Atomicidade:** cópia do dono, hash, histórico, carimbo (do usuário e da sessão atual), revogação das outras sessões e invalidação dos links entram juntos ou nada entra. O usuário nunca fica com um hash e uma cópia do dono de senhas diferentes.
3. **A DEK não muda** e a cópia de recuperação não é tocada; a chave de recuperação não é usada.
4. **Sessões:** depois da troca, só a sessão que a fez continua válida; as outras são recusadas na hora e suas DEKs saem da memória. A chave de vault decifrada na troca é zerada ao fim da operação e não é posta no cache.
5. **Um reset de senha nunca é desfeito nem recusado por causa de uma troca**, mesmo concorrentes.
6. **Trocas concorrentes** produzem um único vencedor; o outro pedido não grava nada.
7. **A sessão que troca a senha não é derrubada** por um refresh simultâneo.
8. **Login concorrente com a senha antiga** não vira sessão válida (ADR-0006, item 11) e não responde `500`.
9. **Senhas só no corpo da requisição:** nunca em log, URL, storage, cache de consultas ou mensagem de erro.
10. **A interface não afirma o que não sabe:** sem resposta, não diz que a troca falhou nem que as outras sessões foram encerradas.

Modos de falha:

- **Resposta perdida** depois de aplicada: a UI orienta (item 10); o cliente não repete a chamada por conta própria (só depois de um `401`, quando ela não foi processada, ADR-0007 item 8).
- **Reinício do servidor:** a troca funciona; o cofre continua exigindo novo login, como antes.
- **Duplo envio:** um único pedido sai.
- **Falha parcial** (erro no meio da gravação): nada é aplicado e as DEKs não saem do cache.
- **Troca de conta em outra aba** com o formulário preenchido: a chamada é recusada pelo cliente (`017`), nada é reenviado e os campos são descartados.
- **Entrada hostil:** senha muito longa, vazia ou com caracteres fora do ASCII é tratada como texto, com o mesmo resultado no login posterior.
- **Estado inconsistente** (usuário sem cópia do dono, ou decifragem que falha): a troca falha sem gravar nada.
- **Adivinhação da senha atual** com um token roubado: não há limite de tentativas (limitação aceita).

## Known Limitations

Aprovadas pelo usuário em 2026-12-13, na revisão do plano:

- Sem limite de tentativas de senha atual incorreta: quem tiver um access token válido pode tentar adivinhá-la enquanto a sessão valer.
- A troca não rotaciona o refresh token da sessão atual.
- Nenhum e-mail avisa que a senha mudou.

## Verification Matrix

| Invariante ou critério | Teste | Prova de que o teste falha sem o comportamento (mutação aplicada) |
| --- | --- | --- |
| 1. Senha atual incorreta não altera nada | `PasswordChangeTests` (`400` em `currentPassword`, banco idêntico) | sem conferir a senha atual |
| Senha errada não desconecta | API: `400`, nunca `401`; web: erro no campo, sessão segue, sem refresh | responder `401`; ignorar o erro de campo |
| Senha nova curta, vazia ou igual à atual | `400` em `newPassword`; web avisa e não envia | sem checar o tamanho; aceitar igual (API e web) |
| Confirmação (só web) | confirmação diferente não envia | sem comparar |
| 2. Atomicidade | gatilho no SQLite derruba a gravação do histórico: `500` e nada muda | sem transação |
| 3. DEK e cópia de recuperação | entradas antigas legíveis, cópia de recuperação idêntica, troca sem DEK em cache | gerar DEK nova; exigir DEK em cache |
| 4. Só a sessão atual sobrevive | duas sessões: a atual responde, a outra recebe `401` no token e no refresh | sem carimbo novo na sessão atual; sem revogar as outras; revogar a atual também; sem esquecer as DEKs |
| Histórico e links de redefinição | hash anterior gravado; link emitido antes é recusado | sem histórico; sem marcar os links |
| 5 e 6. Reset e trocas concorrentes | reset, outra troca, logout ou outra sessão concluídos entre a verificação e a gravação | sem a condição do carimbo; sem a condição da sessão; corrida perdida sempre `409`; histórico do reset com o hash lido antes |
| 7. Refresh simultâneo | troca concluída logo após a leitura do refresh | voltar às duas consultas |
| 8. Login concorrente | troca concluída durante o login: `401`, sem sessão válida | não tratar a falha de decifragem |
| 9. Segredos | depois do envio, varredura de storage, URL, console e caches | gravar a senha no `sessionStorage`; escrevê-la no console |
| 10. Resposta perdida (troca) | rede, `500` e `504`: mensagem orienta; um único pedido | mensagem genérica; reenviar a chamada |
| `401` que a sessão não explica | refresh sem resposta: a tela diz que nada foi feito | mensagem genérica |
| 10. Sair de todos sem confirmação | `401`, `403`, `5xx` e rede: aviso, nunca "encerradas" | tratar `401` como sucesso; afirmar sucesso sempre |
| Confirmação antes de sair de todos | sem confirmar, nenhuma chamada | chamar no primeiro botão |
| Duplo envio (troca e sair de todos) | dois envios antes do redesenho: um pedido | remover `useSingleFlight` |
| Troca de conta em outra aba | formulário preenchido é descartado | não voltar ao início na troca de conta |
| Campos limpos no sucesso | os três vazios, sem sair da tela | não limpar |
| Perfil | login, e-mail e perfil de acesso em português, sem edição | mostrar o valor cru da role |

Sem prova por teste: a transação acrescentada ao `reset-password` (o hash do histórico é relido dentro dela). O teste cobre a releitura, mas não a janela entre a releitura e a gravação.

## Implementation Clarifications

- **Histórico no reset:** um reset que atravessava uma troca gravava no histórico o hash lido antes dela. O `reset-password` passou a reler o hash substituído dentro de uma transação. É a parte do fluxo de redefinição "necessária para as corridas".
- **Motivo de revogação por carimbo:** uma sessão recusada só por carimbo divergente continua registrada como `PasswordReset`, mesmo que a causa seja uma troca. As sessões revogadas pela própria troca recebem `PasswordChange`.
- **Sem mutação do TanStack Query:** o plano pedia mutação com `gcTime: 0`. A troca é uma chamada direta, como as telas de autenticação: não há cache para expirar.
- **`5xx` conta como resposta incerta**, junto com a falta de resposta (um gateway pode desistir depois de a troca ter sido aplicada).
- **Troca de conta em outra aba:** quem descarta o formulário é a volta ao início, que já existia desde o `017`.

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: o endpoint novo, o efeito sobre sessões e links, e as limitações.
- `docs/capabilities/web-interface/README.md`: a tela de configurações (perfil, troca de senha, sair de todos os dispositivos).
- `docs/decisions/ADR-0008-authenticated-password-change.md` e a emenda no topo do `ADR-0001`: trocar "implementação pendente" pelo que foi entregue.
- `docs/decisions/ADR-0006-backend-managed-sessions.md`: acrescentar o motivo de revogação `PasswordChange`.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerar e comitar ([ADR-0004](../../decisions/ADR-0004-versioned-openapi-contract.md)).
- `README.md` (raiz): Current Scope passa a listar a troca de senha autenticada e sair de todos os dispositivos na interface web; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md`: refletir o novo status.
- `docs/guides/web-frontend-conventions.md` (acrescentado na entrega): quando o retorno de `logoutAllSessions()` permite afirmar que as outras sessões caíram.
- `docs/guides/running-locally.md` (acrescentado na entrega): roteiro de verificação manual das configurações de conta.
- `docs/ROADMAP.md` e os links para este plano: caminho em `review/`.

## Outcome

Entregue via [PR #44](https://github.com/0tter-Dev/Keytography/pull/44), mergeada em `main` pelo usuário em 2026-12-13 (merge commit `a092fa5`, sem squash), depois da revisão do plano no [PR #43](https://github.com/0tter-Dev/Keytography/pull/43). Commits da branch: `d87c345` (`POST /auth/change-password` e as correções das corridas de refresh, login e reset), `080740e` (tela de configurações: perfil, troca de senha e sair de todos os dispositivos) e `a16775c` (documentação). Não há registro de rodada de `project-audit` sobre esta entrega.

Validação: no PR, `dotnet build` sem avisos, `dotnet test` 193/193 (19 novos), 496/496 testes do `web/` (28 novos), `lint`, `format:check` e `build` sem erros, contrato e tipos regenerados e CI (`build` e `web`) verde. Depois do merge, a `main` (`a092fa5`) passou em `dotnet test` 193/193, 496/496 testes do `web/` e CI verde. Invariantes provadas por mutação: 20 no backend e 18 no web, todas derrubando algum teste (`Verification Matrix`). Verificação manual em 2026-12-13 contra a API local com banco descartável: senha atual errada no campo; troca, com os campos limpos, a outra sessão recusada no access token e no refresh, a senha antiga recusada e a nova aceita; link de redefinição emitido antes recusado; segunda troca depois de reiniciar a API; "sair de todos" com a API parada (aviso) e no ar (outra sessão encerrada); layout em 375 px. A segunda sessão foi um cliente `curl`, e não um segundo navegador como dizia `Validation`. **Não verificados manualmente:** troca de conta em outra aba e trocas concorrentes (cobertas por teste).

**Sem prova por teste:** a janela entre a releitura do hash e a gravação no `reset-password`. As limitações aceitas estão em `Known Limitations`, e o que divergiu do plano, em `Implementation Clarifications`.

`actual_version_impact: minor`, igual ao `expected_version_impact`: endpoint e tela novos, sem quebra de contrato e sem migração de banco.
