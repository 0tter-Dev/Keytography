---
id: keytography-021
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: medium
sequence: 22
depends_on: [keytography-014, keytography-020]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (governança documental)"
  - "verificação manual no navegador: foco entre telas só pelo teclado, tela de erro de renderização, movimento reduzido emulado, cadastro, cópia da senha e troca de preferência só pelo teclado"
documentation_updates:
  - README.md
  - docs/capabilities/web-interface/README.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Acabamento de acessibilidade da interface web

## Objective

Resolver o foco depois de navegar entre telas e fechar as verificações de acessibilidade que o `keytography-014` deixou só em teste, para que quem usa o teclado não recomece o Tab pela barra lateral a cada tela.

## Context

O `keytography-014` consolidou a interface web e registrou em `Implementation Clarifications` (item 6) e no `Outcome` que, depois de navegar para outra tela, o foco fica no `body`: quem usa o teclado recomeça o Tab pela barra lateral (7 paradas). Registrou também o que não foi verificado à mão: a tela de erro de renderização (só por teste), o `prefers-reduced-motion` emulado (a regra global foi apenas lida) e as ações de cadastro, cópia da senha e troca de preferência só pelo teclado (os controles foram alcançados com Tab, sem disparar a ação). Ordem decidida no [ROADMAP](../../ROADMAP.md): é o acabamento da interface web, depois da atualização de dependências (`keytography-020`).

## Scope

- **Link "Pular para o conteúdo":** primeiro item alcançável da área autenticada, visível ao receber foco (`i18n`, `pt-BR`), que leva o foco ao conteúdo principal.
- **Foco no conteúdo a cada troca de tela:** ao navegar de uma tela para outra por ação da pessoa, o foco vai para o conteúdo principal (um elemento focável só por programa, sem rolar a página). Não age na primeira carga nem em voltar e avançar do navegador, e não rouba o foco de um campo que a própria tela já focou (por exemplo, o aviso de erro de um envio recusado).
- **Verificações manuais pendentes do `014`**, registradas em `Verificação manual`: provocar a tela de erro de renderização no navegador (com uma alteração local descartável, nunca commitada), emular `prefers-reduced-motion` e confirmar que as animações param, e percorrer só pelo teclado o cadastro, a cópia da senha e a troca de preferência.
- Regra do `014` mantida: o que a conferência achar de texto ou CSS corrige-se no próprio PR; o resto vira proposta, registrada em `Implementation Clarifications`.
- Testes novos (RTL) para o link e para o foco entre telas, com a prova por mutação registrada na `Verification Matrix`.
- Roteiro repetível da conferência em `docs/guides/running-locally.md` e regra de uso em `docs/guides/web-frontend-conventions.md`.

## Out Of Scope

- Telas de autenticação anônimas (login, registro): o foco ali segue o fluxo de formulário já tratado no `014`.
- Anúncio por leitor de tela ao trocar de tela (região `aria-live`) e teste com leitor de tela.
- Reorganizar a navegação ou os atalhos de teclado (`keytography-019`).
- Dividir o bundle por rota e rodar `project-audit` sobre a interface inteira (itens em aberto no ROADMAP).
- Qualquer mudança de API, contrato ou dependência.

## Approval

## Acceptance Criteria

- Na área autenticada, o primeiro Tab de uma tela leva ao link "Pular para o conteúdo", visível com anel de foco; Enter leva o foco ao conteúdo principal, e o texto vem do arquivo de tradução.
- Ao navegar para outra tela por clique ou Enter, o foco vai para o conteúdo principal e a página não rola por causa disso; o primeiro Tab seguinte vai ao primeiro controle do conteúdo, não à barra lateral.
- O foco automático não acontece na primeira carga, em voltar e avançar do navegador, nem quando a própria tela já moveu o foco (aviso de erro de envio recusado, diálogos, lixeira).
- O título da aba e os avisos de erro continuam como no `014`.
- A tela de erro de renderização foi vista no navegador e mostra o texto genérico, sem mensagem técnica; o resultado vai para o `Outcome`.
- Com `prefers-reduced-motion` emulado, diálogos, gaveta, esqueleto e barra lateral não animam; o resultado vai para o `Outcome`.
- Cadastro, cópia da senha e troca de preferência foram executados só pelo teclado, com anel de foco visível em cada parada; o resultado vai para o `Outcome`.
- O `README.md` da raiz reflete o estado real da interface web.
- O CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` para a governança documental.
- Verificação manual no navegador, com banco descartável, seguindo o roteiro novo em `docs/guides/running-locally.md`; o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Foco nunca perdido sem querer:** depois de qualquer navegação por ação da pessoa, o foco está em um elemento da tela nova, nunca no `body`.
2. **Sem roubo de foco:** o foco automático não tira o foco de onde a própria tela o colocou (campo, aviso de erro, diálogo) e não acontece na primeira carga, em voltar e avançar do navegador, nem quando o endereço não muda de tela.
3. **Sem efeito colateral de rolagem:** mover o foco para o conteúdo não rola a página.
4. **Nada do usuário no título ou no foco:** o texto do link é fixo e traduzido; nenhum dado de entrada ou conta é usado para decidir o foco.

Modos de falha:

- **Navegação interrompida ou resposta tardia:** uma tela que ainda carrega não pode receber o foco depois de a pessoa já ter navegado para outra; o foco vai para a tela atual.
- **Troca rápida de telas:** várias navegações seguidas terminam com o foco na última, sem erro nem foco preso numa tela que saiu.
- **Conteúdo principal ausente** (tela de erro, 404): o foco cai no melhor elemento disponível, sem exceção.
- **Mesmo endereço, parâmetros diferentes** (por exemplo, a busca rápida abrindo uma entrada): conta como navegação e leva o foco ao conteúdo.
- **Tecla segurada ou clique duplo no link de pular:** um acionamento, um efeito.

## Known Limitations

Nenhuma conhecida até aqui. Limitação aceita já existente: a verificação de contraste e a de responsividade do `014` são amostrais.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Link de pular existe, é o primeiro e leva o foco | teste RTL | mutação: remover o link; mutação: não mover o foco |
| Foco no conteúdo ao navegar | teste RTL | mutação: não focar o conteúdo |
| Sem foco automático na primeira carga e em voltar e avançar | teste RTL | mutação: focar sempre |
| Sem roubo do foco da própria tela | teste RTL (aviso de erro, lixeira, diálogo) | mutação: focar depois da tela |
| Navegação rápida e tela que carrega tarde | teste RTL | mutação: focar a tela antiga |
| Sem rolagem causada pelo foco | navegador (o jsdom não rola) | não se aplica |
| Tela de erro, movimento reduzido e teclado | verificação manual | não se aplica |

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: link de pular, foco entre telas e o que a verificação manual confirmou.
- `README.md` (raiz): Current Scope; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/web-frontend-conventions.md`: regra do foco entre telas e do link de pular.
- `docs/guides/running-locally.md`: roteiro de verificação do acabamento.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
