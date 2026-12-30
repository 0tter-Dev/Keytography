---
id: keytography-021
status: completed
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: minor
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

Em 2026-12-30 o usuário aprovou a ativação e a implementação deste plano ("Merge realizado, vamos à ativação e implementação do `021`"), com o escopo e as decisões combinadas ao criá-lo em 2026-12-29 (dois planos, 020 antes do 021; foco e link de pular só na área autenticada; verificações manuais pendentes do `014` incluídas). A seção `Invariants And Failure Modes` já constava do plano no [PR #59](https://github.com/0tter-Dev/Keytography/pull/59), que o usuário mergeou antes desta aprovação; o plano não toca nenhuma área sensível do `AGENTS.md` (criptografia, senhas, autenticação, controle de acesso), então não há Design Gate adicional.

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

Limitação aceita já existente: a verificação de contraste e a de responsividade do `014` são amostrais. Acrescentadas por esta entrega (todas registradas também na capability, em `Known Limitations Do Polimento`):

- **Telas anônimas fora do foco automático:** login, registro, verificação de e-mail, esqueci e redefinir senha ficam como estão (já em `Out Of Scope`); depois de navegar entre elas o foco fica no corpo da página. Observado na verificação manual (de **Criar conta** para a verificação de e-mail). Fica como proposta de plano, não como correção deste.
- **Movimento reduzido sem emulação da mídia:** o painel de navegador do app não emula `prefers-reduced-motion`; a regra foi conferida aplicando o corpo dela, sem o `@media`, à página aberta e medindo as durações computadas. A condição do `@media` em si é do navegador.
- **Cópia da senha sem clipboard real:** o painel do app nega a permissão de escrita no clipboard, então a ação foi acionada por teclado e rodou, mas a escrita e a limpeza do clipboard seguem cobertas só pelos testes do `009`.

## Implementation Clarifications

Decisões de meio tomadas na implementação, em 2026-12-30. **Confirmadas pelo usuário em 2026-12-30, na revisão do PR #62** (a rotina de entrega pede propô-las antes de codar; foram descobertas ao escrever os testes e ao conferir no navegador):

1. **"Mesmo endereço, parâmetros diferentes" lido como parâmetro de rota.** A tela muda quando o **caminho** muda (`/vault/1` para `/vault/2` conta); só a query string ou o hash mudarem não conta. Nenhuma tela autenticada usa query string para trocar de conteúdo hoje.
2. **Invariante acrescentada (decorre da 2):** diálogo ou gaveta que fecha por causa de uma navegação **não devolve o foco ao botão de origem**, porque isso tiraria o foco do conteúdo da tela nova (no navegador, o Radix devolve o foco ao fim da animação de saída, depois do foco no conteúdo). Foi implementado como `focusAlreadyMoved()` (`lib/focus.ts`) em `DialogContent`, `SheetContent` e na busca rápida. Fechar sem trocar de tela segue devolvendo o foco ao botão de origem.
3. **Entrar na área autenticada por uma navegação conta como troca de tela** (o `AppShell` monta com um `PUSH` ou `REPLACE`, por exemplo depois do login): o foco vai ao conteúdo. Só a primeira carga e voltar e avançar (`POP`) ficam de fora.
4. **A tela de erro e a de endereço inexistente** usam o mesmo hook no próprio `<main>` (cobre o modo de falha "conteúdo principal ausente"), já que substituem a casca.
5. **Estilo do link de pular:** o `not-sr-only` do Tailwind zera o `padding`, então o visual (fundo, `padding`, fonte) fica nas variantes `focus:`; sem isso o link aparecia com 20 px de altura e o texto apertado (visto no navegador).

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Link de pular existe, é o primeiro e leva o foco | `focus-navigation.test.tsx` (4 testes: primeiro Tab, Enter, Tab seguinte, acionamento repetido) | mutações M1 (remover o link), M2 (não mover o foco), M3 (não cancelar a âncora): falham |
| Foco no conteúdo ao navegar | `focus-navigation.test.tsx` (barra lateral, link do conteúdo, busca, login, parâmetro de rota) | M4 (não focar), M10 (ignorar a navegação que monta a casca): falham |
| Sem foco automático na primeira carga e em voltar e avançar | `focus-navigation.test.tsx` | M5 (focar também em `POP`): falha |
| Mesma tela não conta como navegação | `focus-navigation.test.tsx` (query string e hash) | M6 (focar sem a tela mudar): falha |
| Sem roubo do foco da própria tela | `focus-navigation.test.tsx` (campo focado pela tela) | M7 (focar mesmo com o foco no conteúdo): falha |
| Sem roubo do foco por diálogo, gaveta e busca ao fechar | `focus-navigation.test.tsx` (gaveta, busca), `dialog.test.tsx` | M11 (gaveta), M12 (diálogo), M13 (busca): falham |
| Navegação rápida e tela que carrega tarde | `focus-navigation.test.tsx` (várias navegações seguidas; foco já no conteúdo ao fim da navegação, sem espera) | M9 (focar com atraso): falha; o destino é o contêiner da casca, que não depende da tela carregar |
| Tela de erro e endereço inexistente | `focus-navigation.test.tsx` | M14 (remover o hook da tela de erro): falha |
| Sem rolagem causada pelo foco | teste RTL (a chamada leva `preventScroll`) + navegador | M8 (focar sem `preventScroll`): falha; no navegador a rolagem não mudou ao navegar |
| Tela de erro, movimento reduzido e teclado | verificação manual (abaixo) | não se aplica |

## Verificação manual

Em 2026-12-30, com API em `Development` e banco descartável (`keytography-manual.db`, apagado depois), Vite em `localhost:5173` e o painel de navegador do app; contas `manual` (`Admin`) e `tecla`, de teste:

1. **Link de pular:** com a página recarregada, o primeiro Tab foca "Pular para o conteúdo" (fixo no canto, 173 x 36 px, anel de 2 px); Enter leva o foco ao `<main id="conteudo-principal">` sem hash na URL; o Tab seguinte vai a "Lixeira", o primeiro controle da tela.
2. **Foco entre telas:** de **Cofre**, Tab até a primeira entrada e Enter: o foco fica no `<main>` da tela da entrada, com o título de aba genérico, e o Tab seguinte vai a "Editar". Pelo menu lateral a partir de **Configurações**, e pela busca rápida (Ctrl+K, digitar, Enter), o foco também vai ao `<main>`; Esc na busca devolve o foco a quem o tinha. Depois do login o foco já está no `<main>`.
3. **Gaveta no celular (375 px):** Tab, Tab, Enter abre a gaveta (foco em "Fechar menu"); Tab, Tab, Enter em "Cofre" fecha a gaveta e deixa o foco no `<main>` (não no botão do menu), mesmo com a animação de saída de 0,22 s; o Tab seguinte vai a "Lixeira".
4. **Sem rolagem:** com a janela de 260 px de altura e a página rolada, navegar pelo menu lateral não levou a rolagem para o topo (a posição só mudou pelo limite da página nova).
5. **Tela de erro de renderização:** com um `throw` descartável na tela inicial (revertido com `git checkout`, nunca commitado), `/` mostra "Algo deu errado", o texto genérico e "Ir para o início", sem a mensagem técnica nem o nome do banco; o título de aba é "Algo deu errado · Keytography" e o foco está no `<main>` da tela de erro.
6. **Movimento reduzido:** o painel não emula a mídia; apliquei o corpo da regra de `index.css`, lido do CSS carregado, à página e medi as durações computadas: sobreposição da busca de 0,22 s para 0,01 ms, gaveta de 0,22 s para 0,01 ms e uma iteração, transição da barra lateral de 0,2 s para 0,01 ms, esqueleto (sonda com `animate-pulse`) de 2 s infinito para 0,01 ms e uma iteração.
7. **Só pelo teclado:** cadastro de `tecla` (login, e-mail, senha, confirmação e Enter; anel de 2 px em cada parada; leva a "Verificar e-mail"), verificação com o token do log da API, entrada, criação de entrada com a tecla `n` e Enter (aviso "Entrada salva."), troca da **Cor de destaque** com as setas (aplicada na hora e gravada em `keytography.appearance`) e a cópia da senha por Enter. Esta última rodou, mas o painel nega a escrita no clipboard (`NotAllowedError: Write permission denied`) e o app mostrou a mensagem de clipboard indisponível; a escrita e a limpeza não foram confirmadas aqui.
8. **Achado fora do escopo:** nas telas anônimas, depois de navegar (de **Criar conta** e do envio do cadastro), o foco fica no corpo da página; registrado em `Known Limitations`.

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: link de pular, foco entre telas e o que a verificação manual confirmou.
- `README.md` (raiz): Current Scope; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/web-frontend-conventions.md`: regra do foco entre telas e do link de pular.
- `docs/guides/running-locally.md`: roteiro de verificação do acabamento.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome

Entregue em 2026-12-30 pelo [PR #62](https://github.com/0tter-Dev/Keytography/pull/62), aprovado e mergeado pelo usuário na `main` com squash (`c3dc824`). Commit da branch: `2651531`. O plano foi criado no [PR #59](https://github.com/0tter-Dev/Keytography/pull/59) e ativado e implementado no PR #62.

**Impacto de versão:** `minor`, como previsto (funcionalidade nova na interface web: link "Pular para o conteúdo" e foco no conteúdo a cada troca de tela; nenhuma mudança de API, contrato ou dependência).

**Entregue:**

- Link "Pular para o conteúdo" (`SkipLink`), primeiro item da área autenticada, visível só ao receber o foco; leva o foco ao `<main id="conteudo-principal">` sem alterar a URL.
- Foco no conteúdo a cada troca de tela por ação da pessoa (`use-focus-main.ts`), sem rolar a página; não age na primeira carga nem em voltar e avançar (`POP`), nem quando só a query string ou o hash mudam, nem quando o foco já está dentro do conteúdo. A tela de erro e a de endereço inexistente usam o mesmo hook.
- Diálogo, gaveta e busca rápida não devolvem o foco ao botão de origem quando uma navegação já o levou ao conteúdo (`focusAlreadyMoved()` em `lib/focus.ts`).
- Documentação: capability `web-interface`, `README.md` da raiz (Current Scope; Quick Start e Stack sem mudança), `web-frontend-conventions.md`, roteiro novo em `running-locally.md`, `STATUS.md` e `ROADMAP.md`.

**Validação:** 719 testes web (eram 698; 21 novos) e 194 de backend; `tsc`, lint, `format:check` e build sem erros (permanece o aviso de bundle acima de 500 kB); CI verde no PR e na `main` depois do merge. O bundle foi de 738,58 kB (226,82 kB comprimido) para 739,64 kB (227,14 kB comprimido). Prova por mutação: 14 mutações (M1 a M14), todas detectadas pelos testes, nenhuma sobrevivente; a tabela está na `Verification Matrix`.

**Verificação manual** (roteiro em `Verificação manual`, banco descartável apagado ao final): link de pular, foco entre telas (menu lateral, conteúdo, busca rápida, login), gaveta no celular e ausência de rolagem; tela de erro de renderização com texto genérico e sem mensagem técnica; movimento reduzido conferido aplicando o corpo da regra sem o `@media` e medindo as durações computadas (a condição do `@media` em si não foi exercida, porque o painel do app não emula a mídia); cadastro, entrada, criação de entrada e troca da cor de destaque só pelo teclado, com anel de foco visível em cada parada. A cópia da senha foi acionada por Enter e rodou, mas o painel nega a escrita no clipboard, então a escrita e a limpeza não foram confirmadas ali (seguem cobertas pelos testes do `009`).

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #62; o usuário aprovou o PR depois de revisá-lo.

**Limitações:** as três de `Known Limitations` seguem em aberto — telas anônimas (login, registro, verificação de e-mail, esqueci e redefinir senha) deixam o foco no corpo da página depois de navegar entre elas (candidata a plano próprio, ainda não planejada); movimento reduzido sem emulação da mídia; cópia da senha sem clipboard real no painel.
