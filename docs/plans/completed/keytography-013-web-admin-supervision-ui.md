---
id: keytography-013
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 13
depends_on: [keytography-008, keytography-009, keytography-010, keytography-017]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
  - docs/capabilities/authentication-and-users/README.md
decision_records:
  - docs/decisions/ADR-0001-vault-encryption-and-recovery.md
  - docs/decisions/ADR-0003-retroactive-evaluation-bulk-recovery-decrypt.md
  - docs/decisions/ADR-0006-backend-managed-sessions.md
  - docs/decisions/ADR-0007-web-client-secret-handling.md
validation:
  - "dotnet test: 194 testes passando"
  - "web/: npm test (532 testes), lint, format:check e build sem erros; api:types sem diferença"
  - "verificação manual contra a API local com banco descartável, como Admin e como Member"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/decisions/ADR-0007-web-client-secret-handling.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/STATUS.md
---

# UI de supervisão do Admin (mínima)

## Objective

Dar ao usuário `Admin` uma interface para o que o backend já permite: consultar (somente leitura) o cofre de outro usuário e disparar o recálculo retroativo da avaliação de senha. Sem nenhum endpoint novo.

## Context

Já existem, restritos a `Admin`: `GET /vault/users/{userId}/entries`, `GET /vault/users/{userId}/entries/{id}` e `POST /vault/password-evaluation/recalculate`. A supervisão lê a chave do cofre pela cópia de recuperação ([ADR-0001](../../decisions/ADR-0001-vault-encryption-and-recovery.md)) e o recálculo faz isso em lote, para todos os usuários ([ADR-0003](../../decisions/ADR-0003-retroactive-evaluation-bulk-recovery-decrypt.md)).

O plano foi escrito antes dos planos `009` a `012` e revisado em 2026-12-14 contra o código atual. A revisão encontrou que nenhuma tela mostra o identificador da conta (o `Admin` não teria como obtê-lo sem consultar o banco), que a senha "visível" do rascunho contradizia o [ADR-0007](../../decisions/ADR-0007-web-client-secret-handling.md), e que o rascunho descrevia uma "falha parcial" do recálculo que não existe.

O painel completo (diretório de usuários, métricas e saúde do sistema) segue adiado, como registrado em [web-interface](../../capabilities/web-interface/README.md#future-considerations).

## Scope

**Identificador da conta (configurações):**

- O perfil em `/settings` passa a mostrar o **ID da conta** (o `id` que `GET /auth/me` já devolve), com botão de copiar, para o usuário informá-lo ao `Admin`. Usa o mesmo botão de cópia do login no cofre.

**Área de supervisão (`Admin`):**

- Rotas protegidas por sessão **e** por perfil: `/supervision` (informar o ID), `/supervision/:userId` (lista) e `/supervision/:userId/entries/:entryId` (detalhe). O item "Supervisão" da navegação só aparece para `Admin`; um `Member` que abre o endereço volta ao início, sem nenhuma chamada de supervisão.
- Enquanto o perfil ainda não é conhecido, a área mostra carregamento: não redireciona nem chama a API.
- Campo para o ID do usuário, com o formato conferido no cliente antes de qualquer chamada.
- Lista somente leitura (título, login, data), deixando claro de quem é o cofre; cofre vazio, usuário inexistente, falta de permissão e falha de carregamento são mensagens distintas.
- Detalhe somente leitura: login, senha, campos adicionais, força e datas. A senha vem **oculta**, com revelar (volta a ocultar como no cofre próprio) e copiar, pela política do ADR-0007.
- Nenhum controle de criar, editar, excluir, restaurar ou ver histórico.

**Recálculo retroativo:**

- Botão na área de supervisão, com **confirmação** antes (a operação decifra os cofres de todos os usuários), um envio por vez e o resultado em texto: quantas entradas foram **reavaliadas** (o número que a API devolve).
- Sem resposta do servidor, a tela diz que não sabe se o recálculo aconteceu e que repetir é seguro; não reenvia sozinha.

**Backend (só teste):**

- Teste de que um `Member` recebe `403` ao **ler** o cofre de outro usuário pela rota de supervisão (lista e detalhe). Nenhuma mudança de comportamento da API.

## Out Of Scope

- Endpoint novo ou mudança nos existentes (inclui busca de usuário por login ou e-mail).
- Diretório de usuários, métricas e saúde do sistema (evolução futura).
- Qualquer escrita no cofre de outro usuário; lixeira e histórico de outro usuário (a API não os expõe para supervisão).
- Trilha de auditoria do acesso do `Admin` (candidata a plano próprio; ver `Known Limitations`).
- Corrigir as corridas do recálculo no backend (ver `Known Limitations`).
- Alterar o perfil (role) de um usuário.

## Approval

Aprovado pelo usuário em 2026-12-14, depois da revisão do plano contra o código atual: "Concordo com suas recomendações, atualize o plano `013`, subimos como PR de documentação e já pode deixar o plano ativo, na sequência do merge dele já o implementaremos". As recomendações aprovadas: mostrar o ID da conta em Configurações; senha de terceiro oculta, com revelar e copiar; confirmação antes do recálculo; acesso do `Admin` sem trilha de auditoria e perfil antigo aceito até o token vencer, como limitações. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização das capabilities de `authorized_capabilities`; o texto final dessas seções é revisado pelo usuário no PR que ativa o plano.

## Implementation Clarifications

- **2026-12-14, capability de autenticação:** `docs/capabilities/authentication-and-users/README.md` entrou em `authorized_capabilities`, para leitura e atualização, porque o ID da conta aparece nas configurações e a supervisão é uma permissão descrita ali. Aprovado pelo usuário: "Autorizo, inclua a capability no plano junto do próximo PR já com a implementação do `013`".
- **2026-12-14, política de cache de terceiros no ADR:** a invariante 4 (listas e detalhe de outro usuário fora do cache) foi registrada como item 10 do [ADR-0007](../../decisions/ADR-0007-web-client-secret-handling.md), cujo item 2 trata as listas do cofre próprio como dado sem segredo. A regra é a invariante aprovada com o plano; a redação da emenda no ADR é nova e é revisada no PR da entrega.

## Acceptance Criteria

- Todo usuário vê o próprio ID da conta em Configurações e pode copiá-lo.
- Um `Member` não vê o item de navegação nem acessa a área pelo endereço, e a API responde `403` se ele chamar a leitura de supervisão.
- Um `Admin` informa o ID de outro usuário e vê a listagem e o detalhe do cofre dele; a senha vem oculta e só aparece quando revelada.
- Não há controle de criar, editar, excluir, restaurar nem histórico nas telas supervisionadas.
- ID mal formado, usuário inexistente, cofre vazio e entrada inexistente têm mensagens próprias.
- O recálculo só dispara depois da confirmação, uma vez por vez, e mostra o número de entradas reavaliadas.
- Nada de outro usuário permanece em memória depois de sair da tela, do fim da sessão, da troca de conta ou da perda do perfil de `Admin`.
- O `README.md` da raiz reflete o que a interface passa a oferecer.
- O CI (backend e frontend) permanece verde.

## Validation

- `dotnet test`, incluindo o teste novo de `403` para `Member`.
- `npm test`, `lint`, `format:check` e `build` em `web/`, cobrindo o acesso por perfil, a somente leitura, o tratamento do segredo e o recálculo.
- Verificação manual contra a API local com banco descartável: ID copiado por um `Member`, supervisão pelo `Admin` (lista, detalhe, revelar e copiar, ID inexistente), recálculo com confirmação, e tentativa de acesso direto como `Member`.
- CI permanece verde.

## Invariants And Failure Modes

*Plano sensível (controle de acesso entre roles e dados de terceiros): esta seção passa pelo portão de design.*

Invariantes:

1. **O controle de acesso é do servidor** (`403` para `Member`); a interface só o reflete, pelo perfil de `GET /auth/me` (conferido a cada renovação), nunca por dado guardado no navegador.
2. **Perfil desconhecido não é `Member` nem `Admin`:** sem o perfil carregado não há redirecionamento, item de navegação nem chamada de supervisão.
3. **Somente leitura:** a área só emite `GET` em `/vault/users/...`; o único `POST` é o recálculo.
4. **Dado de terceiro não fica em cache:** listas e detalhe usam `gcTime: 0` e chaves próprias, que incluem o usuário supervisionado e nunca se misturam com as do cofre próprio. Nada vai para storage, título ou log.
5. **Senha só sob ação explícita:** oculta por padrão, sem cópia automática, com as regras de revelar e clipboard do ADR-0007.
6. **Perder o perfil fecha a área:** quando a conta conhecida deixa de ser `Admin` (ou muda), as telas e os dados saem.
7. **O recálculo não duplica na mesma tela** e nunca é reenviado pela interface; só um `200` com o número conta como sucesso.
8. **Recálculo é tudo ou nada** (uma única gravação) e repeti-lo sem mudanças dá o mesmo resultado; a interface não descreve sucesso parcial.

Modos de falha:

- Resposta do recálculo perdida (rede, `5xx`, aba fechada): a tela não afirma que funcionou nem que falhou; repetir é seguro.
- ID mal formado (barrado no cliente), usuário sem cofre (`404`), cofre vazio (lista vazia), entrada inexistente (`404`).
- `403` numa tela aberta (perfil mudou e o token já foi renovado): mensagem de falta de permissão, sem dado antigo na tela.
- API lenta ou fora do ar: carregamento e nova tentativa; uma resposta que chega depois de sair da tela é descartada.
- Sessão encerrada ou conta trocada em outra aba: vale a política do `017`, sem mostrar sucesso nem repetir a chamada com a conta nova.
- Valores hostis do outro usuário (título, login, campos): saem como texto, sem HTML nem link automático.

## Known Limitations

Aprovadas pelo usuário em 2026-12-14, na revisão do plano. As das corridas foram deduzidas da leitura do código, não reproduzidas.

- **Sem trilha de auditoria:** o sistema não registra quando o `Admin` lê o cofre de alguém, e a interface torna essa leitura muito mais fácil. Candidata a plano próprio.
- **Perfil antigo até o token vencer:** o servidor autoriza pelo perfil gravado no access token (15 minutos por padrão). Hoje o perfil só muda por edição direta do banco.
- **Sem diretório de usuários:** o `Admin` depende de o usuário informar o ID.
- **Entrada na lixeira:** a listagem supervisionada a omite, mas o detalhe por ID a devolve; um endereço guardado ainda a abre.
- **Duas abas ou dois `Admin`** podem disparar recálculos ao mesmo tempo (o backend não tem trava).
- **Edição durante o recálculo:** uma senha trocada nesse intervalo pode ficar com a nota calculada sobre a anterior, até a próxima edição ou o próximo recálculo.
- **Exclusão definitiva durante o recálculo** pode fazer a operação inteira falhar; repetir resolve.
- **Lixeira fora do recálculo:** entradas excluídas não são reavaliadas.

## Verification Matrix

| Invariante ou critério | Teste (`supervision.test.tsx`, salvo indicação) | Mutação aplicada, com o teste observado falhando |
| --- | --- | --- |
| `403` do servidor para `Member` | `Member_cannot_read_another_users_vault_via_supervision_endpoint` (`VaultEntriesTests`) | grupo de supervisão sem a exigência de role |
| Acesso pelo perfil da API | "acesso por perfil": `Member` nos três endereços; `Admin` vê item e área | guarda sem conferir o perfil; item de navegação sem filtro |
| Perfil desconhecido | "enquanto o perfil não é conhecido…" | desconhecido tratado como `Member` e como `Admin` |
| Somente leitura | "…usando só GET" e "o detalhe não oferece nenhum controle…" | botão de excluir acrescentado |
| Sem cache de terceiros | "sair da tela apaga a lista e o detalhe do cache" | `gcTime: 0` removido da lista e do detalhe |
| Senha oculta por padrão | "a senha vem oculta…" | revelar iniciando ligado |
| Perder o perfil ou trocar de conta | "com o detalhe aberto, quando a pessoa…" | guarda sem conferir o perfil (derruba o caso de perda do perfil; a troca de conta e o fim da sessão vêm do mecanismo do `017`, sem mutação própria nesta entrega) |
| `403` numa tela aberta | "um 403 depois de carregar … tira o dado da tela" | `403` ignorado na lista e no detalhe |
| Recálculo confirmado | "só envia depois da confirmação" | envio direto pelo primeiro botão |
| Recálculo único | "dois disparos…" e "em voo, o botão fica desabilitado…" | sem a trava de envio; sem a trava entre telas |
| Recálculo sem resposta | "com … não afirma nada e não reenvia" | dúvida exibida como sucesso; repetição automática; resposta sem número aceita |
| Recálculo recusado ou de sessão encerrada | "um 403 diz que nada foi feito" e "se a sessão termina…" | `403` tratado como dúvida; fim de sessão ignorado |
| ID e mensagens | "mensagens" | cada validação de ID removida; cofre vazio tratado como usuário inexistente |
| ID da conta nas configurações | "ID da conta nas configurações" | campo removido |

Uma mutação sobreviveu: retirar a `key` do detalhe supervisionado não deixava a senha revelada passar para outra entrada, porque a troca passa pelo carregamento (nada fica em cache). A `key` era redundante e foi removida; o teste continua.

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: área de supervisão implementada, ID da conta nas configurações, limitações, e o painel completo como evolução futura.
- `docs/capabilities/authentication-and-users/README.md`: como o `Admin` consulta um cofre pela interface e onde o usuário encontra o próprio ID.
- `docs/decisions/ADR-0007-web-client-secret-handling.md`: item 10, dados de outro usuário.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: a API não mudou.
- `README.md` (raiz): Current Scope passa a listar a supervisão mínima do `Admin` na interface web, mantendo o painel completo fora do escopo atual; O Quick Start teve só a correção da frase que ainda dava a geração de senha e as telas de conta como em desenvolvimento, além de citar a supervisão; os comandos não mudam, e a Stack também não.
- `docs/guides/running-locally.md`: roteiro de verificação da supervisão com duas contas.
- `docs/guides/web-frontend-conventions.md`: como proteger uma rota por perfil.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2026-12-14 pelo [PR #47](https://github.com/0tter-Dev/Keytography/pull/47), mergeado na `main` sem squash (`571f53e`). Commits da entrega: `10c24a1` (teste de `403` para `Member`), `8154422` (área de supervisão e ID da conta) e `e2bc56d` (documentação). O plano foi revisado e ativado antes, no [PR #46](https://github.com/0tter-Dev/Keytography/pull/46).

**Impacto de versão:** `minor`, como previsto.

**Entregue:** supervisão somente leitura do `Admin` (ID da conta, lista e detalhe, senha oculta até revelar), recálculo retroativo com confirmação, ID da conta em Configurações e o teste de `403` para a leitura supervisionada por `Member`. A API não mudou.

**Validação:** `dotnet build` sem avisos nem erros; `dotnet test` com 194 testes e testes web com 532, repetidos na `main` depois do merge; lint, `format:check` e build sem erros; CI verde no PR e na `main`. As mutações estão na `Verification Matrix`.

**Verificação manual** (API e interface locais, banco descartável apagado ao final; a entrada de teste foi criada por `curl`):

- Como `Member`: Configurações mostrou o ID da conta; a navegação não tinha "Supervisão"; abrir `/supervision` voltou ao início sem chamada de supervisão; a leitura de supervisão pela API respondeu `403` (conferida com `curl`).
- Como `Admin`: o ID informado abriu a lista e o detalhe; a senha veio oculta e apareceu ao revelar; um campo adicional com HTML saiu como texto; `localStorage` e `sessionStorage` vazios; sem estouro horizontal em 375 px.
- Recálculo: nada foi enviado antes da confirmação; confirmado, a tela informou 1 entrada reavaliada; com a API parada, informou que não dava para saber se aconteceu.
- ID bem formado e inexistente: "Usuário não encontrado".
- **Não verificado à mão:** os botões de copiar (o do ID tem teste), a troca de conta entre abas e a perda do perfil com a tela aberta.

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #47.

**Limitações:** as de `Known Limitations`, sem acréscimos.
