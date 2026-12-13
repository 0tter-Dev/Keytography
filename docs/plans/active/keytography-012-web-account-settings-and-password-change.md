---
id: keytography-012
status: active
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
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
validation: []
documentation_updates: []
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

| Invariante ou critério | Teste (a definir na implementação) | Prova de que o teste falha sem o comportamento |
| --- | --- | --- |
| 1. Senha atual incorreta não altera nada | `400` em `currentPassword` e banco idêntico | mutação: gravar antes de verificar |
| Senha errada não desconecta (web) | resposta `400` mostra o erro no campo e a sessão segue | mutação: responder `401` |
| Senha nova curta ou igual à atual | `400` em `newPassword` e estado intacto | mutação: remover a validação |
| 2. Atomicidade | falha injetada na gravação | mutação: gravar em transações separadas |
| 3. DEK e cópia de recuperação | entradas antigas continuam decifráveis; cópia de recuperação idêntica; troca sem DEK em cache | mutação: gerar DEK nova; exigir DEK em cache |
| 4. Só a sessão atual sobrevive | duas sessões: a atual responde, a outra recebe `401` no token e no refresh | mutação: não gravar o carimbo na sessão atual; não revogar as outras |
| Links de redefinição invalidados | link emitido antes da troca é recusado | mutação: não marcar os links |
| 5 e 6. Reset e trocas concorrentes | reset (ou outra troca) concluído entre a verificação e a gravação | mutação: gravar sem condição |
| 7. Refresh simultâneo | troca concluída entre as leituras do refresh | mutação: voltar às duas consultas |
| 8. Login concorrente | troca concluída durante o login: `401`, sem sessão válida | mutação: não tratar a falha de decifragem |
| 9. Segredos | varredura de storage, cache de consultas e logs depois do envio | mutação: persistir o formulário; `gcTime` padrão |
| 10. Resposta perdida (troca) | mensagem orienta; um único pedido | mutação: mensagem genérica de falha; repetir a chamada |
| 10. Sair de todos sem confirmação | `401`, `5xx` e rede: aviso | mutação: tratar `401` como sucesso |
| Duplo envio | dois envios antes do redesenho: um pedido | mutação: remover `useSingleFlight` |
| Troca de conta em outra aba | formulário preenchido é descartado | mutação: manter os campos |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: o endpoint novo, o efeito sobre sessões e links, e as limitações.
- `docs/capabilities/web-interface/README.md`: a tela de configurações (perfil, troca de senha, sair de todos os dispositivos).
- `docs/decisions/ADR-0008-authenticated-password-change.md` e a emenda no topo do `ADR-0001`: trocar "implementação pendente" pelo que foi entregue.
- `docs/decisions/ADR-0006-backend-managed-sessions.md`: acrescentar o motivo de revogação `PasswordChange`.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerar e comitar ([ADR-0004](../../decisions/ADR-0004-versioned-openapi-contract.md)).
- `README.md` (raiz): Current Scope passa a listar a troca de senha autenticada e sair de todos os dispositivos na interface web; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md`: refletir o novo status.

## Outcome
