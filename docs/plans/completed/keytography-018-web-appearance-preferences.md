---
id: keytography-018
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
priority: medium
sequence: 18
depends_on: [keytography-009, keytography-012]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (governança documental)"
  - "verificação manual no navegador: densidades em 375, 768 e 1280 px, avatar em temas e cores, duas abas"
documentation_updates:
  - README.md
  - docs/capabilities/web-interface/README.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/STATUS.md
---

# Preferências de aparência: tema, cor de destaque, avatar e densidade da lista

## Objective

Dar ao usuário, na tela de configurações criada pelo [keytography-012](../completed/keytography-012-web-account-settings-and-password-change.md), o controle da aparência: tema, cor de destaque, avatar gerado e densidade de exibição da lista do cofre. Sem nenhuma mudança no backend.

## Context

Separado do `keytography-012` na revisão de 2026-12-13, para o PR de segurança ficar pequeno. A infraestrutura de tema e cor existe desde o `keytography-007`, mas o único controle é um painel provisório que aparece apenas em desenvolvimento. A lista do cofre (`keytography-009`) tem um único formato.

Revisado em 2026-12-14 contra o código atual. A revisão encontrou que tema e cor são gravados juntos (uma aba antiga desfaria a escolha feita em outra), que a gravação recusada pelo navegador lançaria um erro não tratado (deduzido da biblioteca de estado, não reproduzido), que o login aceita qualquer texto não vazio e que o menu lateral recolhido não tinha lugar definido para o avatar.

## Scope

**Preferências (tela de configurações):**

- Um cartão de aparência em `/settings` com: tema (5 opções), cor de destaque (9 opções), cor do avatar (acompanhar o destaque ou uma das 9) e densidade da lista (4 opções). Cada opção tem nome em texto (a cor nunca é a única informação) e funciona por teclado.
- Remoção do painel provisório "Aparência (desenvolvimento)".
- As preferências ficam em `localStorage`, por navegador, no mesmo registro de tema e cor que já existe. Um registro antigo, sem os campos novos, continua valendo, com o padrão nos que faltam.
- Uma preferência mudada em uma aba **é aplicada nas outras abas abertas**, sem recarregar.
- Se o navegador recusa gravar, a escolha vale na aba até ela ser recarregada, sem erro.

**Avatar:**

- Os dois primeiros caracteres visíveis do login (sem contar espaços), em maiúsculas; um só, se o login tiver apenas um. Um caractere composto (como um emoji) nunca é partido.
- Aparece na tela de configurações e no menu do usuário: barra lateral, gaveta no celular e, **com a barra recolhida, acima do botão de sair**.
- Usa a cor de destaque atual até o usuário escolher outra, e permite voltar a acompanhar o destaque. A cor escolhida é independente da cor de destaque, e o texto usa a mesma regra de cor do texto sobre o destaque.

**Densidade**, aplicada só à lista de entradas ativas:

- **Lista** (padrão): o formato atual.
- **Tabela:** colunas de título, login e data de atualização. Em tela estreita as três continuam, com o texto quebrando linha.
- **Cards:** um cartão por entrada, com título, login e data, em grade.
- **Blocos:** grade compacta só com o título.

A densidade é escolhida **só em Configurações**.

## Out Of Scope

- Cor de destaque customizada, upload de imagem e nome de exibição.
- Guardar preferências no servidor ou por conta.
- Atalho de densidade na própria lista.
- Busca, ordenação, filtros e atalhos de teclado ([keytography-014](../completed/keytography-014-web-visual-polish-and-interactions.md)).
- Densidade na lixeira e nas telas do Admin.

## Approval

Aprovado pelo usuário em 2026-12-14, depois da revisão do plano contra o código atual: "Concordo com su1as recomendações, pode atualizar o plano, abrir o PR e ativar o plano". As recomendações aprovadas: abas sincronizadas quando a preferência muda; densidade só em Configurações; avatar acima do botão de sair com a barra recolhida; e as correções da revisão. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização das capabilities de `authorized_capabilities`; o texto final dessas seções é revisado pelo usuário no PR que ativa o plano.

## Acceptance Criteria

- Mudar o tema ou a cor de destaque reflete na hora em toda a aplicação e persiste depois de recarregar.
- O avatar aparece na tela e no menu (inclusive recolhido), muda de cor na hora e persiste depois de recarregar.
- Cada densidade muda a lista, persiste depois de recarregar, e leva ao mesmo detalhe de entrada, por mouse e por teclado.
- Uma mudança feita em uma aba aparece em outra aberta, sem desfazer as demais preferências.
- As quatro densidades são utilizáveis em 375 px, sem rolagem horizontal da página, inclusive com título e login longos e sem espaços.
- O painel provisório de aparência não existe mais.
- O `README.md` da raiz reflete o que a interface passa a oferecer.
- O CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` para a governança documental.
- Verificação manual no navegador: as quatro densidades em 375, 768 e 1280 px, com título e login longos; uma amostra de temas × cores com o avatar; barra recolhida; e a mudança de preferência com duas abas.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Só preferências em storage:** nenhum dado de conta, entrada ou segredo é gravado; o avatar é calculado a partir de `GET /auth/me`, nunca guardado.
2. **Valor inválido não é aplicado:** o que veio do storage fora do conjunto aceito (editado à mão, versão antiga) é ignorado, campo a campo; ao abrir vale o padrão.
3. **Storage indisponível ou recusando gravar não quebra nada:** a escolha é aplicada e nenhum erro sobe.
4. **Uma aba não desfaz a escolha de outra:** a mudança chega às abas abertas antes de elas gravarem de novo, sem repetir a gravação (sem eco entre abas).
5. **Troca de conta:** as iniciais acompanham a conta atual; as preferências continuam as do navegador.
6. **A densidade só muda a apresentação:** mesmos dados e ordem, mesmo destino, sem nova busca, e nenhuma delas mostra senha. A lixeira e a supervisão não mudam.
7. **Contraste:** o texto do avatar atende ao contraste mínimo nas 9 cores, qualquer que seja o tema.

Modos de falha:

- Registro corrompido (não é JSON) ou apagado em outra aba: a aplicação continua com o que tem.
- Perfil ainda não carregado: sem avatar, sem iniciais de outra conta.
- Login de um caractere, com emoji ou muito longo: o avatar mantém o tamanho.
- Título e login longos sem espaços: quebram linha em todos os formatos.

## Known Limitations

- Preferências são por navegador, não por conta: contas que usam o mesmo navegador compartilham a aparência (aprovada em 2026-12-13).
- Com o navegador recusando gravar, a escolha se perde ao recarregar e não chega às outras abas.

## Implementation Clarifications

Registradas na implementação (2026-12-16), dentro do escopo aprovado:

1. **Só a gravação do storage precisou de tratamento.** A leitura recusada ou o registro corrompido já são capturados pela biblioteca de estado; o tratamento de leitura escrito a princípio sobreviveu à mutação e foi removido. O comportamento é o do invariante 3, com teste.
2. **Na tabela, o link é o título** (não a linha inteira), sempre sublinhado.
3. **Login sem nenhum caractere visível** (o backend o aceita): o avatar mostra um ícone.
4. **Avatar na tela de configurações:** ao lado da escolha da cor, no cartão de aparência.
5. **Ajuste no ambiente de teste:** o `matchMedia` simulado de `test/setup.ts` passa a sobreviver a `vi.unstubAllGlobals()`.
6. **Observado fora do escopo:** em 375 px, um título longo sem espaços alarga a tela de detalhe da entrada (702 px medidos). É anterior a este plano e não é uma das quatro densidades; cabe à passada de responsividade do `keytography-014`. A lixeira e a supervisão não foram medidas.

## Verification Matrix

Cada mutação foi aplicada, o teste falhou e o código foi restaurado (26 mutações).

| Invariante ou critério | Teste | Mutações que o teste pegou |
| --- | --- | --- |
| Tema e cor aplicam e persistem | `appearance-preferences.test.tsx`, `theme-store.test.ts` | não gravar; não gravar a densidade |
| Avatar: iniciais, cor, menu | `initials.test.ts`, `appearance-preferences.test.tsx` | ignorar a cor; texto de cor fixa; não atualizar na troca de conta; partir o emoji; contar caracteres invisíveis; não empilhar com a barra recolhida |
| Só preferências em storage | `appearance-preferences.test.tsx` | guardar o login |
| Valor inválido, campo a campo | `appearance-preferences.test.tsx` | aceitar tema, destaque, cor de avatar ou densidade inválidos; ignorar a volta ao destaque |
| Storage recusando gravar | `appearance-preferences.test.tsx` | gravar sem tratamento |
| Abas não se desfazem | `appearance-preferences.test.tsx` | não ouvir a outra aba; reler por qualquer chave; gravar de volta (eco) |
| Densidades: mesmos dados e destino | `vault-density.test.tsx` | tabela sem link; omitir uma entrada; cards iguais à lista; blocos com login; buscar de novo ao trocar |
| Lixeira não muda | `vault-density.test.tsx` | aplicar a densidade nela |
| Contraste do avatar | `contrast.test.ts` | não recalcular o texto no avatar; uma cor sem seletor de avatar |
| Texto longo não estoura | navegador (o jsdom não calcula layout) | não se aplica |

## Verificação manual

Em 2026-12-16, API e interface locais, banco descartável apagado ao final; a conta e as entradas foram criadas por `curl`:

- Quatro densidades em 375, 768 e 1280 px sem rolagem horizontal, com título e login longos.
- Cor calculada do avatar nas 9 cores: texto preto, de 5,14:1 a 15,65:1; telas conferidas nos temas claro, claro de alto contraste, escuro e escuro de alto contraste.
- Avatar acima do botão de sair com a barra recolhida e presente na gaveta.
- Duas abas: tema e densidade mudados em uma apareceram na outra, sem perder as demais preferências.
- `localStorage` só com `keytography.appearance`; `sessionStorage` vazio.
- **Não verificado à mão:** o navegador recusando gravar (coberto por teste), a troca de conta e um login com emoji.

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: preferências de aparência, avatar e densidades; cor customizada e upload de imagem seguem como evolução futura.
- `docs/guides/web-frontend-conventions.md`: o que fica em `localStorage`, a sincronização entre abas e como acrescentar uma preferência.
- `docs/guides/running-locally.md`: roteiro de verificação das preferências.
- `README.md` (raiz): Current Scope passa a listar as preferências de aparência; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2026-12-16 pelo [PR #50](https://github.com/0tter-Dev/Keytography/pull/50), mergeado na `main` sem squash (`854d191`). Commits da entrega: `429ced5` (preferências, avatar, densidades e testes) e `e2a931c` (documentação). O plano foi revisado e ativado antes, no [PR #49](https://github.com/0tter-Dev/Keytography/pull/49).

**Impacto de versão:** `minor`, como previsto.

**Entregue:** o escopo do plano — cartão de aparência em Configurações (tema, cor de destaque, cor do avatar e exibição da lista do cofre), avatar com as iniciais, preferências por navegador com as abas sincronizadas e a remoção do painel provisório. A API não mudou.

**Validação:** `dotnet build` sem avisos; `dotnet test` com 194 testes e testes web com 589 (57 novos), repetidos na `main` depois do merge; lint, `format:check` e build sem erros (permanece o aviso de bundle acima de 500 kB); CI verde no PR e na `main`. As mutações estão na `Verification Matrix` e a conferência no navegador, em `Verificação manual`.

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #50.

**Pendência registrada:** o título longo sem espaços que alarga a tela de detalhe da entrada no celular (`Implementation Clarifications`, item 6), para o `keytography-014`.

**Limitações:** as de `Known Limitations`, sem acréscimos.
