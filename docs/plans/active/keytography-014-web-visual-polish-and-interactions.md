---
id: keytography-014
status: active
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: medium
sequence: 20
depends_on: [keytography-010, keytography-011, keytography-012, keytography-013, keytography-018, keytography-019]
authorized_capabilities:
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (governança documental)"
  - "verificação manual no navegador: telas em 375, 768 e 1280 px, fluxos só pelo teclado e amostra de temas × cores"
documentation_updates:
  - README.md
  - docs/capabilities/web-interface/README.md
  - docs/guides/running-locally.md
  - docs/guides/web-frontend-conventions.md
  - docs/PROJECT-ARCHITECTURE.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Polimento visual, responsividade e acessibilidade

## Objective

Fechar a fase da interface web com uma passada transversal sobre o que foi construído em `keytography-007` a `013`, `018` e `019`: corrigir os problemas de acessibilidade e de layout já conhecidos e conferir todas as telas com o mesmo olhar.

## Context

Cada plano anterior já entrega estilo básico. Este é a consolidação, em vez de polimento disperso plano a plano.

Revisado em 2026-12-17 contra o código depois do `019`, com os números do contraste refeitos e três acréscimos: as barras fixas (a barra lateral e a superior rolam com a página, observado na entrega do `019`), a lista dos formulários que recebem o foco no erro e a correção de "5 temas" para os 4 temas concretos (o "Automático" resolve para um deles).

Revisado em 2026-12-16 contra o código atual. A busca rápida e os atalhos viraram o [keytography-019](../completed/keytography-019-web-quick-search-and-shortcuts.md), que vem antes. A revisão encontrou pendências que planos anteriores empurraram para cá e não estavam no escopo (tela de endereço inexistente, foco no erro depois do envio, borda dos campos, título longo); que o sucesso ao salvar uma entrada não tem aviso, enquanto os erros já aparecem na própria tela; que não há o que justifique bibliotecas de animação; e que "paleta de cores final" não era verificável (o [guia de identidade](../../guides/identity.md) a deixa para um trabalho de design futuro).

## Scope

**Telas cobertas:** login, registro, verificação de e-mail, esqueci e redefinir senha; estado do sistema; cofre (lista nos quatro formatos, criar, editar, detalhe, histórico e lixeira); configurações; supervisão (entrada, lista e detalhe); endereço inexistente; a busca rápida; os diálogos, a gaveta e a barra lateral recolhida.

**Correções conhecidas:**

- **Endereço inexistente:** tela própria em `pt-BR`, no lugar da tela padrão do roteador (em inglês, com a pilha em desenvolvimento), com o botão "Ir para o início". Fica fora da área autenticada e é a mesma com e sem sessão (sem sessão, o início leva ao login). O mesmo vale para um erro inesperado ao desenhar uma tela (`errorElement` na raiz), sem mostrar detalhe técnico.
- **Foco no erro:** depois de um envio recusado, o foco vai para o aviso de erro, inclusive quando o mesmo erro se repete. Cobre os três formulários com aviso de erro de envio: os de autenticação (`AuthError`), a troca de senha e a entrada (criar e editar). Ficam de fora o aviso do gerador de senha e o erro de carga da lista, que não são envio.
- **Contraste da barra de força** (`keytography-010`) contra a trilha `muted`: só as faixas média (`bg-warning`) e forte (`bg-success`) dos dois temas claros ficam abaixo de 3:1, com 1,49 e 1,97 no claro e 1,63 e 2,16 no claro de alto contraste (medidas de novo em 2026-12-17, iguais às do `010`); a faixa fraca e os temas escuros já passam. Ajustar os tokens ou a trilha até 3:1 (WCAG 1.4.11) e cobrir com a guarda automática de contraste (`contrast.test.ts`). O ícone verde de "critério atendido" (cerca de 2,4:1 no claro) fica como está: é decorativo e o texto ao lado diz o mesmo.
- **Borda dos campos** de formulário e listas de escolha: pelo menos 3:1 contra o fundo, com a mesma guarda. Medido em 2026-12-17: só o tema claro (1,36) e o escuro (1,63) falham; os de alto contraste já passam (16 e 11). A correção é um token novo (`--input`), só para os campos, nos dois temas comuns; `--border` continua nas divisórias de cartão e barra lateral.
- **Barras fixas:** a barra lateral (a partir de `md`) e a barra superior (abaixo de `md`) ficam fixas durante a rolagem, para o botão "Buscar" e a navegação não saírem da vista em uma lista longa, com `scroll-padding` para o elemento focado não ficar escondido sob a barra (WCAG 2.4.11).
- **Texto longo sem espaços:** título, login e nome de campo adicional quebram linha em todas as telas cobertas. Medido no detalhe da entrada (702 px em uma tela de 375 px); no detalhe e na lista da supervisão o problema é indicado pelo código, e a lixeira precisa ser conferida.
- **Título da aba** por tela, com nome genérico (por exemplo, "Cofre · Keytography"): nunca o título, o login ou o identificador de uma entrada ou conta.
- **Aviso de sucesso ao salvar** uma entrada (criar e editar), como o aviso (`sonner`) já usado em outras telas, com texto genérico, mostrado só depois de a API confirmar; como o salvar já leva ao detalhe, o aviso aparece lá. Os erros continuam no próprio formulário. Mover para a lixeira, restaurar e excluir não ganham aviso: o item sai da lista, e para onde vai o foco depois dessa saída entra na passada de conferência.

**Passada de conferência:**

- Responsividade em 375, 768 e 1280 px.
- Teclado: todos os fluxos principais sem mouse, com o foco sempre visível e devolvido ao fechar um diálogo.
- Contraste do texto sobre o destaque, em amostra dos 4 temas concretos × 9 cores (o "Automático" resolve para um dos quatro).
- Animações: as existentes (diálogos e gaveta, em CSS) conferidas, inclusive com movimento reduzido. Se a conferência pedir uma transição nova, ela é em CSS.

O que a conferência encontrar e couber nesses critérios é corrigido no mesmo plano; o que pedir funcionalidade nova vira proposta de outro plano.

## Out Of Scope

- Qualquer funcionalidade nova de domínio.
- Busca rápida e atalhos ([keytography-019](../completed/keytography-019-web-quick-search-and-shortcuts.md)).
- Paleta de cores final e redesenho da identidade visual.
- Bibliotecas de animação (`motion`, `@formkit/auto-animate`).
- Divisão do bundle por rota.
- Comportamento sem conexão e aviso de alterações não salvas.
- i18n além de `pt-BR` (política já documentada para depois desta consolidação).

## Approval

Aprovado pelo usuário em 2026-12-17, depois da revisão do plano contra o código atual: "Concordo com os ajustes que propôs e suas recomendações para as decisões que mencionou". As recomendações aprovadas: tela de endereço inexistente própria, sem a barra lateral e igual com e sem sessão, com o botão "Ir para o início"; token novo `--input` para a borda dos campos, sem mudar `--border`; aviso de sucesso só ao salvar entrada; barras lateral e superior fixas dentro deste plano; um PR só, com a regra de que a passada de conferência corrige o que for de CSS ou texto e o resto vira proposta de outro plano. A aprovação cobre o plano, incluindo `Invariants And Failure Modes`, `Known Limitations` e a leitura e atualização da capability de `authorized_capabilities`; o texto final dessas seções e os detalhes fixados na escrita são revisados pelo usuário no PR que ativa o plano.

## Acceptance Criteria

- Um endereço inexistente, com e sem sessão, mostra a tela própria em `pt-BR` com um caminho de volta; um erro ao desenhar uma tela não expõe detalhe técnico.
- Depois de um envio recusado pela API, o foco está no aviso de erro (autenticação, troca de senha e entrada), também quando o mesmo erro se repete.
- As barras de força (todas as faixas) e as bordas dos campos atingem 3:1 nos 4 temas concretos, conferidas por `contrast.test.ts`.
- A barra lateral (a partir de `md`) e a superior (abaixo de `md`) permanecem à vista ao rolar uma lista longa, o botão "Buscar" fica sempre alcançável e o elemento focado nunca fica escondido sob a barra.
- Nenhuma tela coberta tem rolagem horizontal em 375, 768 e 1280 px, inclusive com textos longos sem espaços.
- Cada tela tem um título de aba próprio, sem dado do usuário.
- Salvar uma entrada nova ou editada mostra um aviso de sucesso.
- Registrar, entrar, criar uma entrada, copiar a senha, mover para a lixeira, restaurar e mudar uma preferência são possíveis só com o teclado.
- Uma amostra dos 4 temas concretos × 9 cores (incluindo os dois de alto contraste) mantém o texto legível sobre os elementos de destaque.
- O `README.md` da raiz reflete o estado real da interface web.
- O CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` para a governança documental.
- Verificação manual no navegador, com banco descartável: cada tela coberta nos três tamanhos, os fluxos só pelo teclado e a amostra de temas × cores.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

- **Nenhum dado nas novas superfícies:** título de aba, tela de erro e avisos não levam segredo, título de entrada, login ou identificador.
- **A tela de erro não expõe detalhe interno:** nem mensagem de exceção, nem pilha, nem resposta da API.
- **O controle de acesso das rotas não muda:** a tela de endereço inexistente não revela o que existe na área autenticada ou de `Admin`; fica fora do `RequireAuth` e é igual com e sem sessão.
- **Título por tela, fixo:** vem da rota, nunca de parâmetro, entrada ou conta, e toda rota tem um (um teste percorre a tabela de rotas).
- **Aviso de sucesso só depois da confirmação da API,** sem dado da entrada no texto.
- **Barras fixas não cobrem o foco nem prendem a rolagem:** o elemento focado fica visível e o teclado continua alcançando o conteúdo.
- **Movimento respeita `prefers-reduced-motion`;** nenhuma animação bloqueia a interação.
- **Contraste e foco preservados** em todas as combinações tema × cor (a guarda `contrast.test` continua passando).
- **Telas montadas não mostram dado de outra conta** depois da troca (o polimento não pode reintroduzir cache próprio).

Modos de falha:

- Erro ao desenhar uma tela: tela genérica com caminho de volta, sem laço de erro.
- Envio recusado mais de uma vez seguida: o foco volta ao aviso a cada vez.
- Salvar que falha ou cuja resposta se perde: nenhum aviso de sucesso.
- Erro na própria tela de erro ou no botão "Ir para o início": não há laço; o botão é um link comum para `/`.

## Known Limitations

- A verificação de contraste das telas e a de responsividade são amostrais, não exaustivas.
- O bundle segue sem divisão por rota (cerca de 739 kB, 225 kB comprimido depois do `019`, com o aviso de tamanho no build), registrado como adiado em 2026-12-16.
- Sem conexão, as telas continuam como hoje.

## Verification Matrix

| Invariante ou critério | Teste (a definir na implementação) | Prova de que o teste falha sem o comportamento |
| --- | --- | --- |
| Endereço inexistente e erro ao desenhar | rota desconhecida e componente que lança | mutação: remover a rota curinga e o tratamento de erro |
| Foco no erro | envio recusado, inclusive repetido, nos três formulários | mutação: não mover o foco; mutação: não trocar a chave do aviso |
| Endereço inexistente igual com e sem sessão | rota desconhecida com e sem sessão | mutação: mover a rota curinga para dentro do `RequireAuth` |
| Contraste de barras e bordas | `contrast.test.ts` (4 temas, todas as faixas, token `--input`) | mutação: voltar os tokens anteriores |
| Título sem dado do usuário, em toda rota | título em cada rota, percorrendo a tabela | mutação: incluir o título da entrada; mutação: remover o título de uma rota |
| Aviso ao salvar | sucesso e falha do envio | mutação: avisar também na falha |
| Barras fixas e foco visível | navegador (o jsdom não calcula layout) | não se aplica |
| Movimento reduzido | navegador (animações em CSS) | não se aplica |
| Texto longo não estoura | navegador (o jsdom não calcula layout) | não se aplica |

## Documentation Updates

- `docs/capabilities/web-interface/README.md`: `Current Status` para `implemented` (a interface web funcionalmente completa para esta fase) e as limitações que restarem.
- `README.md` (raiz): Quick Start e Current Scope finais desta fase.
- `docs/guides/web-frontend-conventions.md`: regras de título de aba, foco em erro, contraste de bordas e barras (a nota de que as bordas de campo nos temas comuns são decorativas deixa de valer), barras fixas e quebra de texto longo.
- `docs/guides/running-locally.md`: roteiro da conferência de telas.
- `docs/PROJECT-ARCHITECTURE.md`: confirmar, na Architectural Direction, que a interface web está consolidada e que Mobile/Desktop (e i18n `en`/`es`) podem ser planejados a partir daqui.
- `docs/STATUS.md` e `docs/ROADMAP.md`: refletir o novo status.

## Outcome
