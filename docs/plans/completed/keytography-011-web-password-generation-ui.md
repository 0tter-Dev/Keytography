---
id: keytography-011
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 11
depends_on: [keytography-009, keytography-010]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
decision_records:
  - docs/decisions/ADR-0006-backend-managed-sessions.md
  - docs/decisions/ADR-0007-web-client-secret-handling.md
validation: []
documentation_updates: []
---

# UI de geração de senha

## Objective

Integrar o gerador de senha (`keytography-006`) aos formulários de entrada de cofre, como uma ferramenta acessível no momento de criar/editar uma entrada.

## Context

`POST /passwords/generate` já existe e não muda: aceita tamanho (1 a 128), uso de símbolos, exclusão de caracteres ambíguos e nota mínima (0 a 100; ausente vale 70); retorna a senha gerada com a nota e o detalhamento (mesmo formato exibido pelo `keytography-010`). Exige autenticação, não persiste nada e não acessa a DEK.

**Revisão do plano (2026-10-23, contra a API real, aprovada pelo usuário antes da ativação).** Achados e decisões:

- O contrato OpenAPI declara só o `200`; na prática o endpoint responde **400** (`ValidationProblem` com erros de campo, para tamanho ou nota mínima fora da faixa) e **422** (`{ message }`, não ProblemDetails, quando 50 tentativas não atingem a nota mínima). O cliente trata os dois à mão, com mensagens próprias em `pt-BR` (não o texto do servidor).
- O gerador avalia a senha **sem histórico**, então o critério de reuso sempre aprova: a nota mostrada no modal pode ser maior que a da entrada depois de salva (limitação registrada).
- O [ADR-0007](../../decisions/ADR-0007-web-client-secret-handling.md) manda que mutações devolvam só o `id`; aqui a resposta é a própria senha. **Esta entrega emenda o ADR-0007 com uma exceção explícita** para o gerador: o valor existe só no estado do modal, a mutação usa `gcTime: 0` e `reset()` ao fechar, e nada vai para o cache de consultas (aprovada pelo usuário em 2026-10-23).
- A senha gerada aparece **oculta por padrão** no modal, com revelar e copiar pelas mesmas peças do `009` (`SecretValue` e a limpeza do clipboard do ADR-0007); "Usar esta senha" aplica o valor ao campo e "Cancelar" não altera nada (aprovado em 2026-10-23).
- O modal mostra a nota e o detalhamento reaproveitando o componente do `keytography-010`, por isso `depends_on` passa a incluir o `010` (aprovado em 2026-10-23).
- Sobrescrever uma senha já digitada ocorre só pelo clique explícito em "Usar esta senha", sem diálogo extra de confirmação (aprovado em 2026-10-23); na edição, a senha anterior continua no histórico depois de salvar.

## Scope

- Um botão "Gerar senha" ao lado do campo de senha do formulário de entrada do `keytography-009` (criar e editar) que abre um modal (`components/ui/dialog`) com os parâmetros: tamanho (1 a 128; padrão 20), símbolos (padrão ligado), excluir caracteres ambíguos (padrão desligado) e nota mínima (0 a 100; vazio equivale ao padrão 70 do servidor). Os parâmetros são validados no cliente com os mesmos limites e, se o servidor ainda responder 400, os erros de campo aparecem junto aos campos. Os parâmetros **não** são persistidos (valores padrão a cada abertura).
- Botão "Gerar" (e "Gerar novamente" depois do primeiro resultado) sem fechar o modal; desabilitado enquanto uma geração está em andamento. A senha gerada aparece oculta, com revelar (ocultação automática do `009`), copiar e o `PasswordStrength` do `010` com a nota e o detalhamento devolvidos.
- "Usar esta senha" preenche o campo de senha do formulário (valor, marcado como alterado e validado) e fecha o modal; "Cancelar", Esc e clique fora fecham sem alterar o campo e descartam o valor gerado.
- Tratamento dos erros: **422** com mensagem própria (tente um tamanho maior ou uma nota mínima menor); **400** como erros dos campos; rede, 5xx e demais falhas com mensagem genérica, sem perder os parâmetros escolhidos; **401** que a sessão não explica avisa que nada foi feito, e o que a sessão explica (fim de sessão, troca de conta) fica só com os avisos do `017` (mesma regra `captureSessionContext`/`isUnexplainedUnauthorized` do `009`).
- Camada de API tipada própria do gerador (`features/vault/` ou módulo irmão), no padrão de `vault-api.ts`: a mutação usa `gcTime: 0`, `reset()` ao fechar o modal e ao desmontar, e uma resposta que chega depois de o modal fechar é descartada.
- Emenda ao ADR-0007 (exceção do gerador) e atualização do guia de convenções, na mesma entrega.

## Out Of Scope

- Qualquer mudança na lógica de geração, no endpoint ou no contrato OpenAPI (já implementados em `keytography-006`); declarar os erros 400 e 422 no OpenAPI seria mudança de backend e exigiria plano próprio.
- Novos critérios de avaliação.
- Persistir preferências do gerador ou um histórico de senhas geradas.
- Frases-senha, pronunciáveis ou outros modos de geração.
- Gerador fora do formulário de entrada (por exemplo, uma tela avulsa).

## Approval

Ativado e aprovado pelo usuário em 2026-12-12, ao pedir explicitamente a ativação e a implementação deste plano. **A seção `Invariants And Failure Modes` (com `Known Limitations` e `Verification Matrix`) foi revisada contra a API real e aprovada pelo usuário em 2026-10-23** (revisão do plano, [PR #36](https://github.com/0tter-Dev/Keytography/pull/36)), junto com a emenda ao ADR-0007; **os cinco acréscimos marcados com "(2026-12-12)" foram levantados na releitura antes de codar e aprovados pelo usuário nesse dia, antes da ativação** ("Aprovo todos os cinco acréscimos, então pode ativar e implementar o `011`"). O plano não altera API, banco nem contrato (`expected_version_impact: minor`), e a única capability autorizada é `web-interface`.

## Acceptance Criteria

- Gerar uma senha com parâmetros válidos mostra-a oculta no modal, com a nota e o detalhamento; "Usar esta senha" preenche o campo de senha do formulário e fecha o modal.
- Cancelar, Esc ou clique fora fecham o modal sem alterar o campo de senha, e reabrir o modal não mostra o valor anterior.
- Gerar com parâmetros que tornam a força mínima inatingível (422) mostra uma mensagem específica, com os parâmetros mantidos para ajustar.
- Tamanho ou nota mínima fora da faixa são recusados no cliente e, se o servidor responder 400, os erros aparecem nos campos correspondentes.
- "Gerar novamente" com os mesmos parâmetros produz uma senha diferente, sem fechar o modal, e nunca reaproveita a resposta anterior.
- Copiar a senha gerada segue a política de clipboard do ADR-0007 (limpeza programada).
- Fim de sessão ou troca de conta com o modal aberto descarta o valor gerado e o clipboard pendente.

## Validation

- Testes de componente cobrindo o modal (parâmetros, sucesso, aplicar, cancelar, 422, 400, rede/5xx, 401 com e sem explicação da sessão, gerar de novo, resposta que chega depois de fechar) com a API mockada.
- Teste de que o valor gerado não vai para storage, URL, título nem `console`, e não fica no cache de consultas depois de fechar o modal.
- Verificação manual gerando senhas com parâmetros variados contra a API local, incluindo o caso de força mínima inatingível e o aplicar em criar e em editar.
- `npm run api:types` sem diferença (nenhum endpoint alterado) e CI verde.

## Invariants And Failure Modes

Revisada contra a API real e aprovada pelo usuário em 2026-10-23 (revisão do plano); a aprovação formal do plano acontece na ativação.

Invariantes (devem valer sempre):

- **A senha gerada só existe na memória do modal e, depois de aplicada, do campo do formulário:** nunca em URL, log, storage, título nem cache de consultas; fechar o modal sem aplicar a descarta (a mutação é redefinida).
- **Cancelar não altera o campo de senha** do formulário; aplicar só acontece pelo clique em "Usar esta senha".
- **Uma geração por vez:** o botão fica desabilitado durante a chamada; uma resposta que chega depois de o modal fechar (ou de a tela ser deixada) é descartada e nunca preenche o campo.
- **422 tem mensagem própria; 400 vira erro de campo;** qualquer outra falha mostra mensagem genérica sem perder os parâmetros escolhidos; um 401 sem explicação da sessão avisa que nada foi feito, e um 401 explicado pela sessão (fim, troca de conta) deixa só o aviso do `017`.
- **Gerar de novo produz uma chamada nova e um valor novo:** a aleatoriedade vem do backend; a UI não reaproveita resposta anterior nem cache.
- **Fim de sessão ou troca de conta** com o modal aberto desmonta o modal e descarta o valor; o clipboard pendente é limpo pelo `SessionController` (ADR-0007).
- **A senha gerada é tratada como qualquer segredo do `009`:** oculta por padrão, revelar com ocultação automática em 30 s, valor renderizado como texto e campos sem corretor ortográfico nem preenchimento automático.
- **A nota do modal não é a nota final:** o gerador não avalia reuso; o modal não promete a nota que a entrada terá depois de salva.
- **Nada no modal salva a entrada (2026-12-12):** Enter num parâmetro, "Gerar", "Gerar novamente" e "Usar esta senha" nunca enviam o formulário da entrada (o modal é filho do formulário na árvore do React, e o evento de envio sobe por ela mesmo com o modal fora dele no DOM).
- **Cada senha nova começa oculta, e a anterior some (2026-12-12):** pedir outra geração descarta a anterior; se a nova falhar, não fica senha na tela nem "Usar esta senha".
- **Sem gerador durante o salvamento (2026-12-12):** o botão "Gerar senha" fica desabilitado enquanto o formulário salva, para nenhuma senha aplicada ficar fora do que foi enviado.
- **Aplicar deixa o campo de senha oculto (2026-12-12),** mesmo que estivesse revelado.
- **Valores de borda (2026-12-12):** a nota mínima `0` é enviada como 0 (só o campo vazio usa o padrão 70 do servidor); tamanho e nota mínima só aceitam inteiros; uma resposta 200 sem senha conta como erro e nunca preenche o campo.

## Known Limitations

- A senha gerada trafega pela API (TLS na implantação real; HTTP local em desenvolvimento).
- **O contrato OpenAPI declara só o `200` do gerador:** o cliente trata 400 e 422 à mão; se o backend declarar os erros no futuro, o schema deve ser regenerado e o tratamento revisto.
- **A nota do modal ignora o reuso** (o gerador avalia sem histórico), então pode ser maior que a nota da entrada salva.
- O valor da senha gerada está no atributo `value` do campo oculto do modal (visível em "copiar como HTML" e a extensões do navegador), como a senha revelada do `009`.
- O gerador usa um conjunto fixo de caracteres e não garante uma de cada classe; nota mínima baixa com tamanho curto pode gerar senhas fracas por escolha do usuário.
- Uma resposta de rede perdida deixa o modal em erro genérico; gerar de novo é inofensivo (nada é salvo).

## Verification Matrix

Testes: `password-generator.test.tsx` (49). Mutações manuais: um script edita o código, roda esse arquivo e restaura. **32 mutações: 30 mortas e 2 equivalentes** (numeradas; as equivalentes estão depois da tabela).

| Invariante ou critério | Teste | Mutações que o fazem falhar |
| --- | --- | --- |
| Cancelar, Esc e clique fora não alteram o campo; reabrir não mostra o valor nem os parâmetros anteriores | os três modos de fechar na edição | 21 (valor reaproveitado entre aberturas); 30 (parâmetros mantidos) |
| "Usar" preenche o campo (validado), fecha e não salva; o valor vai no salvamento | criar e editar com o corpo do `POST`/`PUT`; erro de senha obrigatória some | 18 (não fecha); 19 (não preenche); 20 (não valida) |
| Nada no modal salva a entrada | Enter nos parâmetros e todos os botões, ao criar e ao editar | 01 (o envio sobe ao formulário) |
| 422 tem mensagem própria e mantém os parâmetros; o texto do servidor não aparece | resposta 422 com `message` | 14 (tratado como genérico); 29 (texto do servidor) |
| 400 vira erro de campo; limites inteiros validados no cliente | 400 com campos; valores fora da faixa, decimais, expoente e texto; limites 1, 128 e 100 | 10 (decimal e expoente); 11 e 12 (sem limites); 15 (erros de campo ignorados) |
| Nota mínima 0 vai como 0, vazio vai `null` | corpo da chamada | 08 (0 vira vazio); 09 (vazio vira 0) |
| 200 sem senha é erro e nunca preenche | respostas `{}` e senha vazia | 13 (aceita) |
| Gerar de novo chama outra vez, mostra o valor novo e começa oculto; falha ou parâmetro inválido não deixa a anterior | duas respostas; revelar antes; sucesso seguido de 422 e de parâmetro inválido | 02 (não descarta); 03 (herda o revelado) |
| Uma geração por vez | botão desabilitado; dois envios no mesmo instante; nada fica travado depois | 04 (botão habilitado); 05 (sem trava); 31 e 32 (trava não é solta) |
| Resposta tardia descartada, mesmo com o modal reaberto | resposta presa, Esc, reabrir | 21 |
| "Gerar senha" desabilitado durante o salvamento | `POST` preso | 06 |
| "Usar" deixa o campo oculto | revelar antes de usar | 07 |
| 401 sem explicação avisa; com explicação fica só o aviso do `017` | refresh 503; refresh 401; troca de conta | 17 (nunca avisa); a 16 é equivalente |
| Fim de sessão, expiração e troca de conta descartam o valor e limpam o clipboard | os três com o modal aberto | o descarte é das rotas protegidas e do `SessionController` (provados nos testes deles); aqui se prova o resultado |
| Segredo fora de storage, URL, título, `console` e cache depois de fechar | gerar, revelar, copiar e cancelar | 22 (sem `gcTime: 0`); 24 (grava no storage); 25 (`console`) |
| Oculta por padrão, só leitura, sem corretor nem preenchimento | atributos do campo gerado | 26 (visível); 27 (sem `spellCheck`) |
| Força vem do `PasswordStrength` do `010` | medidor e critérios no modal | 28 (sem o componente) |

**Mutantes equivalentes** (sobrevivem sem indicar lacuna): **16** (avisar também o 401 que a sessão explica): nesse caso o modal já saiu da tela, porque a sessão encerrada leva ao login e a conta trocada volta ao início; a regra é mantida por ser a do `009`. **23** (sem o `reset()` ao desmontar): desmontar já solta o observador da mutação, e o `gcTime: 0` a remove; o `reset()` fica como defesa pedida pelo plano.

## Implementation Clarifications

Decisões de implementação, sem mudar escopo, API nem contrato. Foram tomadas durante o código, sem consulta, e descritas no PR #40, que o usuário aprovou e mergeou; não houve confirmação item a item.

- **Trava síncrona para "uma geração por vez" (2026-12-12):** o estado de "gerando" só muda na renderização seguinte, então dois envios no mesmo instante faziam duas chamadas (mutação 05 sobreviveu na 1ª tentativa). Uma `ref` trava o envio até a resposta ou a validação falhar.
- **Tamanho e nota mínima são campos de texto com teclado numérico (2026-12-12):** um campo `number` devolve vazio para o que não entende, e a nota mínima vazia valeria o padrão em silêncio.
- **`VaultFailure` ganhou `unprocessable` (2026-12-12)** para o 422, e a chamada do gerador mora em `vault-api.ts`, junto das demais do cofre.
- **Pedir outra geração com parâmetro inválido também descarta a anterior (2026-12-12),** pela mesma razão da falha do servidor.
- **`CheckboxField` novo em `components/ui/` (2026-12-12),** e `PasswordInput` passou a aceitar ações ao lado e um sinal para voltar a ocultar.

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: documentar a ferramenta de geração integrada, as limitações (nota sem reuso, contrato OpenAPI só com o `200`) e a emenda ao ADR-0007.
- `docs/decisions/ADR-0007-web-client-secret-handling.md`: acrescentar a exceção do gerador (resposta com a senha só no estado do modal, `gcTime: 0` e `reset()`), com a data e a forma de aprovação.
- `docs/guides/web-frontend-conventions.md`: seção "Segredos e dados sensíveis" cobre o gerador; "Formulários" ganha a regra do formulário dentro de um diálogo e a do campo numérico.
- `docs/guides/running-locally.md`: acrescentar ao roteiro "Verificando o cofre na interface web" a geração, o 422 e o aplicar/cancelar.
- `README.md` (raiz): Current Scope passa a listar o gerador de senhas na interface web; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md`: refletir o novo status.

## Outcome

Entregue via [PR #40](https://github.com/0tter-Dev/Keytography/pull/40), aprovada e mergeada em `main` pelo usuário em 2026-12-12 (merge commit `611bdef`, sem squash), depois da revisão do plano no [PR #36](https://github.com/0tter-Dev/Keytography/pull/36) e de cinco acréscimos a `Invariants And Failure Modes` aprovados antes da ativação. Commits da branch: `d02fddc` (ativação) e `553e34d` (gerador nos formulários de criar e editar: diálogo com os parâmetros, senha oculta com revelar e copiar, força devolvida pela API e "Usar esta senha", que preenche sem salvar; exceção do gerador no [ADR-0007](../../decisions/ADR-0007-web-client-secret-handling.md), item 9). Não há registro de rodada de `project-audit` sobre esta entrega.

Validação: no PR, `npm run lint`, `format:check` e `build` sem erros, `api:types` sem diferença (nenhum endpoint alterado), 456/456 testes do `web/` (eram 407; 49 novos) e `dotnet test` 174/174. Depois dos merges desta entrega e do [PR #41](https://github.com/0tter-Dev/Keytography/pull/41), a `main` (`89b02d8`) passou em 468/468 testes do `web/`, `dotnet test` 174/174 e CI verde. Invariantes provadas por mutação: 32 mutações, 30 mortas e 2 equivalentes (`Verification Matrix`). Verificação manual em 2026-12-12 contra a API local com banco descartável: Enter nos parâmetros gera sem salvar; 422 com tamanho 4 e nota 100; tamanho 200 recusado no campo; criar e editar com a senha gerada, com a anterior no histórico; Esc e clique fora não alteram o campo; tema claro em 375×812 e rolagem em 375×520. **Não verificados manualmente:** copiar e a limpeza do clipboard (cobertos por teste) e um leitor de tela real.

As limitações aceitas estão em `Known Limitations`. A verificação desta entrega expôs que o formulário de entrada, do `009`, enviava duas vezes com dois disparos no mesmo instante; como o mesmo valia para outras telas, a correção ficou fora deste plano, no PR #41 (`patch`, merge commit `89b02d8`).

`actual_version_impact: minor`, igual ao `expected_version_impact`: recurso visível novo no cliente web, sem mudança de API, banco ou contrato.
