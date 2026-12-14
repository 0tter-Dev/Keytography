---
id: keytography-018
status: active
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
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
- Busca, ordenação, filtros e atalhos de teclado ([keytography-014](../backlog/keytography-014-web-visual-polish-and-interactions.md)).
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

## Verification Matrix

| Invariante ou critério | Teste (a definir na implementação) | Prova de que o teste falha sem o comportamento |
| --- | --- | --- |
| Tema e cor aplicam e persistem | teste da tela e do store | mutação: não gravar |
| Avatar: iniciais, cor, menu | teste de componente, com login curto e com emoji | mutação: ignorar a cor escolhida; partir o emoji; não atualizar na troca de conta |
| Só preferências em storage | varredura de `localStorage` depois de usar a tela | mutação: guardar o login |
| Valor inválido | teste com valor inválido por campo | mutação: aceitar o valor lido |
| Storage recusando | teste com `setItem` falhando | mutação: remover o tratamento |
| Abas não se desfazem | teste com o evento `storage` de outra aba | mutação: não reler o registro |
| Densidades: mesmos dados e destino | um teste por densidade | mutação: omitir o link ou uma entrada |
| Lixeira não muda | teste da lixeira com densidade escolhida | mutação: aplicar a densidade nela |
| Contraste do avatar | guarda de contraste (`contrast.test.ts`) | mutação: fixar uma cor de texto no avatar |
| Texto longo não estoura | verificação manual em 375 px (o jsdom não calcula layout) | não se aplica: observação no navegador |

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: preferências de aparência, avatar e densidades; cor customizada e upload de imagem seguem como evolução futura.
- `docs/guides/web-frontend-conventions.md`: o que fica em `localStorage`, a sincronização entre abas e como acrescentar uma preferência.
- `docs/guides/running-locally.md`: roteiro de verificação das preferências.
- `README.md` (raiz): Current Scope passa a listar as preferências de aparência; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
