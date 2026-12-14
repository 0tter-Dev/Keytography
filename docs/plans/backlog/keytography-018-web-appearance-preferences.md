---
id: keytography-018
status: backlog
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
validation: []
documentation_updates: []
---

# Preferências de aparência: tema, cor de destaque, avatar e densidade da lista

## Objective

Dar ao usuário, na tela de configurações criada pelo [keytography-012](../completed/keytography-012-web-account-settings-and-password-change.md), o controle da aparência: tema, cor de destaque, avatar gerado e densidade de exibição da lista do cofre. Sem nenhuma mudança no backend.

## Context

Separado do `keytography-012` na revisão de 2026-12-13, para o PR de segurança ficar pequeno. A infraestrutura de tema e cor existe desde o `keytography-007`, mas o único controle é um painel provisório que aparece apenas em desenvolvimento. A lista do cofre (`keytography-009`) tem um único formato.

## Scope

- Seletor de tema (5 opções) e de cor de destaque (9 opções), usando o `theme-store` existente.
- Remoção do painel provisório "Aparência (desenvolvimento)".
- **Avatar:** as duas primeiras letras do login, em maiúsculas, na tela de configurações e no menu do usuário. Usa a cor de destaque atual até o usuário escolher uma das 9 cores, e permite voltar a acompanhar o destaque. A cor do avatar é independente da cor de destaque, com contraste legível nos 5 temas.
- **Densidade**, aplicada só à lista de entradas ativas (a lixeira não muda):
  - **Lista** (padrão): o formato atual.
  - **Tabela:** colunas de título, login e data de atualização; em tela estreita, sem rolagem horizontal da página.
  - **Cards:** um cartão por entrada, com título, login e data, em grade.
  - **Blocos:** grade compacta só com o título.
- As preferências ficam em `localStorage`, por navegador.

## Out Of Scope

- Cor de destaque customizada, upload de imagem e nome de exibição.
- Guardar preferências no servidor ou por conta.
- Busca, ordenação, filtros e atalhos ([keytography-014](./keytography-014-web-visual-polish-and-interactions.md)).
- Densidade na lixeira e nas telas do Admin.

## Approval

## Acceptance Criteria

- Mudar o tema ou a cor de destaque reflete na hora em toda a aplicação e persiste depois de recarregar.
- O avatar aparece na tela e no menu, muda de cor na hora e persiste depois de recarregar.
- Cada densidade muda a lista na hora, persiste depois de recarregar, e leva ao mesmo detalhe de entrada, por mouse e por teclado.
- As quatro densidades são utilizáveis em 375 px, sem rolagem horizontal da página.
- O painel provisório de aparência não existe mais.
- O `README.md` da raiz reflete o que a interface passa a oferecer.
- O CI permanece verde.

## Validation

- `npm test`, `lint` e `build` em `web/`.
- Verificação manual das densidades em 375 px, 768 px e 1280 px, e de uma amostra de temas × cores com o avatar.
- CI permanece verde.

## Invariants And Failure Modes

*Rascunho: confirmar na aprovação do plano.*

- **Só preferências em storage:** nenhum dado de conta, entrada ou segredo é gravado; o avatar é calculado a partir de `GET /auth/me`, nunca guardado.
- **Valor inválido ou storage indisponível** (editado à mão, versão antiga, navegador que recusa gravar): a aplicação usa o padrão e continua funcionando.
- **Troca de conta:** as iniciais acompanham a conta atual; as preferências continuam as do navegador.
- **A densidade só muda a apresentação:** mesmos dados e ordem, sem nova busca, e nenhuma delas mostra senha.
- **Contraste:** o texto do avatar é legível em todas as combinações de tema e cor.
- **Duas abas:** a última escolha gravada vale; não há sincronização imediata entre elas.

## Known Limitations

Aprovada pelo usuário em 2026-12-13, na revisão dos planos:

- Preferências são por navegador, não por conta: contas que usam o mesmo navegador compartilham a aparência.

## Verification Matrix

| Invariante ou critério | Teste (a definir na implementação) | Prova de que o teste falha sem o comportamento |
| --- | --- | --- |
| Tema e cor aplicam e persistem | teste da tela e do store | mutação: não gravar |
| Avatar: iniciais, cor, menu | teste de componente | mutação: ignorar a cor escolhida; não atualizar na troca de conta |
| Só preferências em storage | varredura de `localStorage` depois de usar a tela | mutação: guardar o login |
| Valor inválido ou storage recusando | teste com valor inválido e `setItem` falhando | mutação: aceitar o valor lido |
| Densidades: mesmos dados e destino | um teste por densidade | mutação: omitir o link ou uma entrada |
| Lixeira não muda | teste da lixeira com densidade escolhida | mutação: aplicar a densidade nela |
| Contraste do avatar | guarda de contraste (`contrast.test.ts`) | mutação: fixar uma cor de texto |

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: preferências de aparência, avatar e densidades; cor customizada e upload de imagem seguem como evolução futura.
- `docs/guides/web-frontend-conventions.md`: o que fica em `localStorage` e como o tema é escolhido, se o texto atual citar o painel provisório.
- `README.md` (raiz): Current Scope passa a listar as preferências de aparência; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/STATUS.md`: refletir o novo status.

## Outcome
