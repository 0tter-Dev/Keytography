---
id: keytography-019
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 19
depends_on: [keytography-009, keytography-018]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (governança documental)"
  - "verificação manual no navegador: atalhos pelo teclado, busca em 375 e 1280 px, preferência em duas abas"
documentation_updates:
  - README.md
  - docs/capabilities/web-interface/README.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Busca rápida do cofre e atalhos de teclado

## Objective

Dar acesso rápido, por teclado e por toque, às entradas do próprio cofre: uma busca rápida por título e login, e atalhos para abri-la e para criar uma entrada. Sem nenhuma mudança no backend.

## Context

Separado do [keytography-014](../completed/keytography-014-web-visual-polish-and-interactions.md) na revisão de 2026-12-16, para o PR de comportamento novo ficar pequeno e a passada de acessibilidade do `014` cobrir também o que entra aqui.

A interface não tem campo de busca em lugar nenhum (o [keytography-009](../completed/keytography-009-web-vault-entries-ui.md) deixou a busca rápida para depois) nem atalho de teclado. A consulta da lista do cofre já traz o que a busca precisa (título, login e data de atualização) e nunca traz senha.

## Scope

**Busca rápida:**

- Um diálogo com a lista das entradas **ativas do próprio cofre**, construído com `cmdk` dentro do diálogo do projeto. Filtra por título e login: o texto digitado precisa estar **contido** em um dos dois, sem diferenciar maiúsculas nem acentos. A ordem é a da lista do cofre.
- Escolher uma entrada (Enter, clique ou toque) abre o detalhe dela e fecha a busca.
- Abre por **Ctrl+K** (Cmd+K no macOS), pela tecla **`/`** e por um **botão "Buscar"** visível: na barra lateral (também recolhida) e, no celular, na barra superior.
- Estados: carregando, erro com nova tentativa, cofre vazio e nenhum resultado.
- Só existe na área autenticada.

**Atalhos:**

- **Ctrl/Cmd+K** abre a busca em qualquer tela autenticada, inclusive com o foco em um campo; não faz nada com outro diálogo ou a gaveta abertos.
- **`/`** abre a busca e **`n`** abre `/vault/new`. São atalhos de uma tecla: não disparam com o foco em um campo (texto, lista de escolha ou área editável), com diálogo ou gaveta abertos, nem nas telas de criar e editar entrada. `n` também não dispara nas telas de supervisão.
- Um cartão **Atalhos de teclado** em `/settings` lista os atalhos e permite **desligar os de uma tecla** (WCAG 2.1.4). Ligados por padrão. A preferência é por navegador, no mesmo registro das preferências de aparência, e vale nas outras abas.

## Out Of Scope

- Buscar na lixeira, na supervisão, nos campos adicionais ou no histórico.
- Campo de filtro na lista do cofre, ordenação e filtros.
- Remapear atalhos ou criar outros.
- Ações dentro da busca (copiar senha, editar, excluir) e comandos de navegação.
- Aviso de alterações não salvas ao sair de um formulário.
- Polimento visual, responsividade e acessibilidade das telas existentes ([keytography-014](../completed/keytography-014-web-visual-polish-and-interactions.md)).
- Qualquer biblioteca além de `cmdk`.

## Approval

Aprovado pelo usuário em 2026-12-16, depois da revisão do `keytography-014` contra o código atual: "Concordo com as recomendações, crie o plano `019` já ativo, atualize o `014` e então subimos o PR documental". As recomendações aprovadas para este plano: separar a busca e os atalhos do `014`; `/` abre a busca; atalhos de uma tecla desligáveis, ligados por padrão e sem disparar em formulários e diálogos; `cmdk` como única biblioteca nova; busca só no próprio cofre, sem a lixeira, com botão visível no celular. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização das capabilities de `authorized_capabilities`; o texto final dessas seções, e os detalhes fixados na escrita (filtro por trecho sem acentos, Ctrl/Cmd+K também dentro de campos, `n` fora da supervisão), são revisados pelo usuário no PR que ativa o plano.

## Acceptance Criteria

- Nas telas autenticadas, Ctrl+K, Cmd+K, `/` e o botão "Buscar" abrem a busca; nas telas de entrada (login, registro e afins) ela não existe.
- Digitar um trecho do título ou do login, com ou sem acentos e maiúsculas, mostra a entrada; Enter ou clique leva ao detalhe dela; `Esc` fecha e devolve o foco.
- Carregando, erro com nova tentativa, cofre vazio e nenhum resultado têm cada um a sua mensagem.
- `n` abre a criação de entrada; `/` e `n` não disparam em campos, com diálogo ou gaveta abertos, nem nas telas de criar e editar; `n` não dispara na supervisão.
- Desligar os atalhos de uma tecla em Configurações desativa `/` e `n` (Ctrl/Cmd+K continua), persiste depois de recarregar e vale nas outras abas.
- A busca é utilizável em 375 px, sem rolagem horizontal, inclusive com título e login longos sem espaços.
- O `README.md` da raiz reflete o que a interface passa a oferecer.
- O CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` para a governança documental.
- Verificação manual no navegador, com banco descartável: cada atalho, a busca só com o teclado, a busca em 375 e 1280 px com textos longos, e a preferência em duas abas.
- O tamanho do bundle antes e depois de acrescentar `cmdk` é registrado no `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Só a lista do próprio cofre:** a busca usa apenas `GET /vault/entries`; nunca busca detalhe, histórico, lixeira ou supervisão, e nenhuma senha é mostrada ou indexada.
2. **Nada do que se busca é guardado:** o texto digitado e os resultados não vão para storage, URL, título da aba ou `console`, e o texto é descartado ao fechar. A única coisa nova gravada é a preferência dos atalhos.
3. **Nenhum dado de outra conta:** na troca de conta, no logout e na expiração da sessão a busca fecha e esquece o que foi digitado.
4. **Atalho de uma tecla não age onde a pessoa está digitando ou decidindo:** campos, diálogos, gaveta, telas de criar e editar; nem combinado com Ctrl, Meta ou Alt.
5. **Desligado é desligado:** com a preferência desativada, `/` e `n` não fazem nada; um valor inválido no storage cai no padrão (ligado), sem descartar as outras preferências.
6. **Um acionamento, um efeito:** tecla segurada ou repetida não abre dois diálogos nem navega várias vezes; composição de texto (IME) é ignorada; o navegador não executa junto a ação padrão do atalho.

Modos de falha:

- Lista lenta, com erro ou sem conexão: os estados da busca, sem resultado de outra conta.
- Entrada excluída em outra aba: a busca pode mostrá-la até a lista ser atualizada; o detalhe se comporta como um link direto.
- Sessão expira com a busca aberta: vai para o login, sem a busca.
- Entradas com o mesmo título e login: cada uma é um item próprio e leva ao seu detalhe.
- Título ou login hostil (HTML, muito longo): aparece como texto e quebra linha.
- Teclado em que `/` exige Shift ou AltGr: o atalho é decidido pelo caractere digitado.

## Known Limitations

- A busca cobre só título e login das entradas ativas do próprio cofre.
- Escolher uma entrada na busca com um formulário preenchido descarta o que foi digitado, como já acontece ao clicar no menu; não há aviso de alterações não salvas.
- Sem paginação: a busca carrega e lista todas as entradas, como a lista do cofre.
- O navegador ou uma extensão pode reservar Ctrl/Cmd+K; o botão "Buscar" continua disponível.

## Implementation Clarifications

Registradas na implementação (2026-12-16), dentro do escopo aprovado; a revisão do PR é a aprovação delas:

1. **Ctrl/Cmd+K com a busca aberta** não faz nada além de impedir a ação do navegador; os atalhos de navegação do `cmdk` (Ctrl+K, J, N, P) foram desligados para não moverem a seleção. Com outro diálogo aberto, a tecla fica com o navegador.
2. **`n` e `/`:** `N` por Caps Lock vale e Shift+N não; `AltGr` não conta como modificador; com o foco em caixa de marcação, botão ou link, o atalho vale (não são campos de texto).
3. **A busca também fecha ao navegar**, inclusive com voltar e avançar do navegador, e não reabre.
4. **A preferência** é o campo `singleKeyShortcuts` do registro `keytography.appearance`.
5. **Observado fora do escopo:** a barra lateral e a barra superior rolam com a página, então em uma lista longa o botão "Buscar" sai da vista (os atalhos continuam). É o layout anterior a este plano; cabe à conferência de responsividade do `keytography-014`.

## Verification Matrix

Cada mutação foi aplicada, um teste falhou e o código foi restaurado (51 mutações).

| Invariante ou critério | Teste | Mutações que o teste pegou |
| --- | --- | --- |
| Abrir, fechar e foco | `quick-search.test.tsx` | sem foco no campo; não devolver o foco; atalhos do `cmdk` ligados |
| Só a lista do cofre | `quick-search.test.tsx` | buscar o detalhe; pedir a lista sem abrir |
| Nada é guardado | `quick-search.test.tsx` | guardar o texto digitado; não descartar ao fechar |
| Troca de conta, sessão e navegação | `quick-search.test.tsx` | não amarrar à conta; reabrir ao voltar |
| Atalhos ignoram campos, diálogos e formulários | `shortcuts.test.ts`, `quick-search.test.tsx` | cada tipo de campo; caixa de marcação como campo; não detectar diálogo; não informar busca aberta; formulários; supervisão |
| Modificadores, repetição e IME | `shortcuts.test.ts` | Ctrl+Alt, Ctrl+Shift e Ctrl+Meta; ignorar a plataforma; Meta; AltGr; Shift+N; repetição; composição; tecla já tratada; não impedir o padrão |
| Preferência desligada, inválida e gravada | `shortcuts.test.ts`, `quick-search.test.tsx`, `appearance-preferences.test.tsx` | ignorar a preferência; não gravar; aceitar valor inválido |
| Filtro por título e login | `quick-search.test.tsx` | acentos ou maiúsculas contarem; sem `trim`; filtrar pelo id; ignorar o login; valor do item pelo título; filtro do `cmdk` |
| Estados da busca | `quick-search.test.tsx` | sem carregando; sem erro; vazio igual a sem resultado |
| Texto longo não estoura | navegador (o jsdom não calcula layout) | não se aplica |

A sessão que expira leva ao login pela própria árvore de rotas: o teste cobre o comportamento, sem mutação neste plano.

## Verificação manual

Em 2026-12-16, API e interface locais, banco descartável apagado ao final; a conta e as entradas foram criadas pela API:

- Ctrl+K, `/` (foco no campo, sem a barra digitada) e o botão na barra superior; setas e Enter; `Esc` devolvendo o foco.
- Busca por `AGENCIA` achando "Agência Central"; entrada com título e login longos em 375 e 1280 px, sem rolagem horizontal.
- `n` abrindo a criação; no formulário, `n/x` digitado como texto e `/` ignorado fora do campo.
- Atalhos desligados em uma aba: a outra acompanhou; `n` e `/` ignorados e Ctrl+K abrindo a busca.
- Botão de lupa na barra lateral recolhida; `localStorage` vazio depois de buscar e, depois de mudar a preferência, só `keytography.appearance`.
- **Não verificado à mão:** Cmd+K no macOS, troca de conta e expiração de sessão (cobertos por teste).

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: busca rápida, atalhos, a preferência que os desliga e as limitações.
- `docs/guides/web-frontend-conventions.md`: como acrescentar um atalho e quando ele não pode disparar.
- `docs/guides/running-locally.md`: roteiro de verificação da busca e dos atalhos.
- `README.md` (raiz): Current Scope passa a listar a busca rápida e os atalhos; Stack: revisar se `cmdk` deve constar; Quick Start: constatação deliberada de que não muda.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2026-12-16 pelo [PR #53](https://github.com/0tter-Dev/Keytography/pull/53), mergeado na `main` sem squash (`246527d`). Commits da entrega: `f501180` (busca, atalhos e testes) e `4a67baa` (documentação). O plano foi criado e ativado antes, no [PR #52](https://github.com/0tter-Dev/Keytography/pull/52).

**Impacto de versão:** `minor`, como previsto.

**Entregue:** o escopo do plano — busca rápida nas entradas ativas do próprio cofre (Ctrl/Cmd+K, `/` e botão "Buscar"), o atalho `n` e o cartão de atalhos em Configurações, com a opção de desligar `/` e `n`. Biblioteca nova: `cmdk` 1.1.1. A API não mudou.

**Validação:** `dotnet build` sem avisos; `dotnet test` com 194 testes e testes web com 653 (64 novos), repetidos na `main` depois do merge; lint, `format:check` e build sem erros (permanece o aviso de bundle acima de 500 kB); CI verde no PR e na `main`. O bundle foi de 720,89 kB (219,07 kB comprimido) para 738,69 kB (225,14 kB). As mutações estão na `Verification Matrix` e a conferência no navegador, em `Verificação manual`.

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #53.

**Pendência registrada:** a barra lateral e a barra superior rolam com a página, e o botão "Buscar" sai da vista em uma lista longa (`Implementation Clarifications`, item 5), para o `keytography-014`.

**Limitações:** as de `Known Limitations`, mais a do item 5.
