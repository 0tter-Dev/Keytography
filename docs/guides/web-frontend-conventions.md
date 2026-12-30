# Convenções de código da interface

## Purpose

Padrão de código, estilo e organização para **toda implementação de interface** do Keytography. Nasceu com a interface web (`web/`, `keytography-007`), mas vale como regra geral do projeto: interfaces futuras (inclusive Mobile/Desktop) devem seguir os mesmos princípios de reuso e de tokens, adaptando só o que a plataforma exigir.

A meta é consistência e reuso — componentes, classes, variáveis e animações definidos **uma vez** e reaproveitados, sem excesso de configuração, sem CSS inline e sem ajustes pontuais espalhados.

## Stack da interface web

React 19 + TypeScript (modo `strict`) + Vite, Tailwind CSS v4, componentes no estilo shadcn/ui (Radix UI + `class-variance-authority`), TanStack Query (dados da API), React Router, Zustand (estado de UI leve), `react-i18next`, Vitest + React Testing Library. Escolha e alternativas descartadas: ver [PROJECT-ARCHITECTURE.md](../PROJECT-ARCHITECTURE.md#selected-technology-direction).

### Dependências: só entram no plano que as usa

Não instalamos biblioteca "para o futuro". Cada uma entra no plano cujo código a consome, para evitar conflitos, peso extra e configuração ociosa. React Hook Form + Zod (com `@hookform/resolvers`) entraram em `keytography-008`, com as telas de autenticação; `cmdk` entrou em `keytography-019`, com a busca rápida.

**Não adotadas** (decisão de 2026-12-16): Motion e `@formkit/auto-animate`; as transições da interface são em CSS.

## Estrutura de pastas (`web/src`)

```
api/          cliente tipado (openapi-fetch) e schema.d.ts GERADO — nunca editar à mão
app/          providers globais e roteador
components/
  ui/         primitivos reutilizáveis (Button, Badge, Card, Sheet, Dialog, Skeleton...) — agnósticos de domínio
  layout/     casca da aplicação (AppShell, navegação, marca)
features/     uma pasta por área funcional (health/, theme/, auth/, vault/, ...)
i18n/         configuração e arquivos de tradução (locales/pt-BR.json)
lib/          utilitários (cn, formatação de data, clipboard de segredos...)
styles/       index.css — Tailwind + tokens de design
test/         setup global dos testes
```

Regra de dependência: `features/*` pode usar `components/*`, `lib/*`, `api/*`; `components/ui` nunca importa de `features/*`.

## Nomenclatura

- Componentes React: `PascalCase.tsx`, um componente principal por arquivo, nome do arquivo = nome do componente.
- Hooks, stores, utilitários e módulos sem componente: `kebab-case.ts` (`use-health.ts`, `theme-store.ts`).
- Testes ficam ao lado do código: `Nome.test.tsx` / `nome.test.ts`.
- Atributos de tema/destaque e chaves persistidas usam `kebab-case` (`light-high-contrast`, `light-blue`).
- Chaves de tradução em `camelCase`, agrupadas por área (`nav.openMenu`, `health.status.healthy`).

## Estilo: tokens, nunca valores soltos

1. **Só utilitários semânticos.** Componentes usam `bg-background`, `text-foreground`, `bg-surface`, `border-border`, `text-muted-foreground`, `bg-primary`/`text-primary-foreground`, `bg-destructive`, `bg-success`, `bg-warning`... Nunca `bg-white`, `text-gray-700`, hex ou `oklch()` dentro de componentes.
2. **Sem variantes `dark:`.** O tema troca os valores dos tokens (`data-theme` no `<html>`); o componente não sabe qual tema está ativo.
3. **Sem CSS inline** (`style={{...}}`) nem arquivos de CSS por componente para ajustes pontuais. Se um padrão se repete, vira variante do componente. Única exceção aceita: injetar variáveis CSS que uma biblioteca de terceiros só expõe via `style` (ex.: `sonner`, em `components/ui/sonner.tsx`), apontando para os tokens; e a geometria dinâmica que classes estáticas não expressam (ex.: a largura em porcentagem da barra do medidor de força, `PasswordStrength`), que usa `style` só para essa propriedade, nunca para cor nem espaçamento.
4. **Variantes tipadas com `cva`.** Um componente com aparências diferentes expõe `variant`/`size` (ver `components/ui/button.tsx`), em vez de receber `className` ad hoc em cada uso.
5. **`cn()`** (`lib/utils.ts`) para combinar classes condicionais; a última classe vence conflitos do Tailwind.
6. **Valores de design novos entram como token** em `styles/index.css` (cor, raio, animação), não como número mágico no componente.
7. **Responsividade mobile-first.** Estilo base = telas pequenas; `md:`/`lg:` ampliam. Sem largura fixa em pixels para layout.
8. **Respeitar as preferências do usuário** sempre: tema, cor de destaque, densidade de exibição (lista do cofre) e `prefers-reduced-motion` (já tratado globalmente em `index.css`).

## Temas e cores de destaque

Duas dimensões independentes aplicadas como atributos no `<html>`:

- `data-theme`: `light` (creme), `light-high-contrast` (branco), `dark` (cinza), `dark-high-contrast` (preto). A preferência `system` não é um atributo: é resolvida para `light`/`dark` conforme `prefers-color-scheme` (`features/theme`).
- `data-accent`: `green` (padrão), `lime`, `purple`, `red`, `blue`, `light-blue`, `orange`, `yellow`, `pink`.

### Como usar o destaque (três tokens, três papéis)

| Papel | Token / utilitário | Exemplo |
| --- | --- | --- |
| **Preenchimento** (botão principal, item ativo) | `bg-primary` + `text-primary-foreground` | `Button` default, item ativo da navegação |
| **Traço sobre o fundo** (ícone, anel de foco, borda de realce, texto grande de destaque) | `text-accent-ink`, `ring`/`outline-ring` | ícones da marca, foco global |
| **Qualquer outra coisa** | **não use o destaque** — use `foreground`, `muted-foreground`, `border` | texto corrido, rótulos |

Por que dois tokens para "o mesmo" destaque: o tom escolhido pelo usuário funciona bem como *preenchimento*, mas alguns (amarelo, limão, azul-claro, verde, laranja, rosa) ficam quase invisíveis como *traço* sobre fundos claros. `--accent-ink` é o **mesmo destaque** (mesmo matiz e croma) com a luminosidade limitada por tema (`--ink-max-l`: 0.58 no claro/creme, 0.55 no claro de alto contraste, sem limite nos escuros), então nunca some contra o fundo. **Não use `text-primary`** para ícones/texto sobre o fundo.

### Contraste: números e guarda automática

Medições (cálculo a partir dos tokens e conferência no navegador, nas 36 combinações tema × destaque):

- texto sobre o destaque (`primary-foreground`, cor escolhida pela luminosidade do destaque; limiar OKLCH `L = 0.6`, onde preto e branco têm o mesmo contraste): **≥ 5.14:1** (WCAG AA exige 4.5:1);
- destaque como traço (`accent-ink`, foco e ícones) contra `--background` e `--surface`: **≥ 3.4:1** medido no navegador (WCAG 1.4.11 exige 3:1) — antes do `accent-ink` o pior caso era 1.2:1 (amarelo sobre creme);
- texto e texto secundário sobre fundo/superfície: ≥ 5.5:1 em todos os temas (alto contraste chega a AAA).

Observação: nos temas claros/escuros comuns, o `accent-ink` serve para ícones, foco e texto **grande**; texto pequeno em destaque exigiria 4.5:1 (só os dois temas de alto contraste chegam lá). A borda dos campos (`Input`, `SelectField`) usa o token `--input`, com ≥ 3:1 contra fundo e superfície nos 4 temas (WCAG 1.4.11); `--border` é só das divisórias (cartão, tabela, barra lateral) e fica abaixo disso de propósito. As faixas da barra de força (`--destructive`, `--warning`, `--success`) precisam de ≥ 3:1 contra a trilha `muted`: os dois temas claros trocam `--warning` e `--success` por tons mais escuros.

**Guarda:** `src/styles/contrast.test.ts` lê os valores reais de `styles/index.css` (inclusive `--input` e as faixas da barra de força) e confere que `Input` e `SelectField` usam `border-input`; falha se qualquer uma dessas garantias regredir (um destaque, tema ou limite alterado sem conferir contraste). Ao adicionar um destaque ou tema novo, o teste já o cobre se ele seguir o mesmo formato de tokens; o que o CSS calcula só em runtime (gamut/mapeamento) continua pedindo uma conferência visual no navegador, registrada no PR.

As preferências de interface (tema, destaque, cor do avatar, densidade e atalhos de uma tecla) são persistidas em um único registro de `localStorage` (`keytography.appearance`, `features/theme/theme-store.ts`), e é **só isso** que o projeto grava no navegador; `index.html` aplica tema e destaque salvos antes do React montar, para não piscar o padrão. Se mudar a chave ou o formato, atualize os dois lados. Uma cor de avatar própria entra por `data-avatar-color` no elemento, que recalcula `--primary`/`--primary-foreground` só ali: não use `style` nem repita a fórmula.

**Preferência nova:** acrescente o campo no store com o valor padrão, inclua-o em `partialize`, valide-o em `merge` (campo a campo: inválido ou ausente não é aplicado) e ofereça-o no cartão correspondente de Configurações (`AppearanceCard` ou `ShortcutsCard`). O registro é gravado inteiro, e `AppearanceController` o relê no evento `storage` para uma aba não desfazer a escolha de outra; uma preferência guardada fora dele precisaria do mesmo cuidado.

## Atalhos de teclado

Os atalhos da área autenticada são decididos por uma função pura, `shortcutFor` (`features/quick-search/shortcuts.ts`), e ligados por `useShortcuts`, chamado pelo `AppShell`. Para acrescentar um:

- decida-o em `shortcutFor` e cubra em `shortcuts.test.ts`; um só ouvinte de teclado, sem `keydown` espalhado por tela;
- **atalho de uma tecla** respeita a preferência que o desliga (WCAG 2.1.4) e não dispara em campos, com diálogo ou gaveta abertos, nem nas telas de criar e editar; liste-o no `ShortcutsCard`;
- o ouvinte reconhece um diálogo aberto pelo `role="dialog"`/`"alertdialog"`: diálogos novos usam `components/ui/dialog` ou `sheet`;
- quando o atalho age, ele impede a ação padrão do navegador; tecla repetida e composição de texto (IME) são ignoradas.

Nos testes, `test/setup.ts` simula `ResizeObserver` e `scrollIntoView`, que o `cmdk` usa e o jsdom não implementa.

## Telas, erros e foco

- **Título de aba:** toda rota declara `handle` com `titled('chave')` (`app/route-title.ts`); a chave é de `titles.*` em `pt-BR.json`, o título sai como "Cofre · Keytography" e **nunca** leva título, login ou identificador de entrada ou conta. `AppShell`, `AuthLayout` e as telas de erro aplicam o título; um teste percorre a tabela de rotas e exige um título em cada.
- **Endereço inexistente e erro de renderização:** a rota curinga `*` fica **fora** do `RequireAuth` (igual com e sem sessão) e o `errorElement` de cada rota de topo mostra a tela genérica, sem ler o erro. Tela nova entra na tabela de rotas, com título.
- **Envio recusado:** o aviso é `ErrorAlert` (`components/ui/alert.tsx`), que recebe o foco ao montar; o formulário guarda a falha com `useSubmitFailure` (`lib/use-submit-failure.ts`) e dá ao aviso `key={attempt}`, para o foco voltar quando o mesmo erro se repete. Um `unauthorized` que o cliente já explica não mostra aviso.
- **Salvar:** o aviso de sucesso (`toast.success`) é genérico, sem dado da entrada, e só depois de a API confirmar.
- **Diálogos:** `DialogContent` devolve o foco ao elemento que o tinha ao abrir (o Radix só o faz sozinho com um `DialogTrigger`); quem precisa de outro destino cancela o foco em `onCloseAutoFocus`. Quando um item some de uma lista (lixeira), mova o foco para o vizinho ou para o título da tela, nunca o deixe no vazio.
- **Foco ao trocar de tela** (`keytography-021`): o `AppShell` chama `useFocusMainOnNavigate` (`components/layout/use-focus-main.ts`), que leva o foco ao `<main id="conteudo-principal" tabindex="-1">` quando o **caminho** muda por ação da pessoa, sem rolar (`preventScroll`). Não age na primeira carga nem em voltar e avançar (`POP`), nem se o foco já está dentro do conteúdo: **uma tela que quer o foco em um campo ou aviso seu o foca ao montar** (o efeito do filho roda antes do hook e vence). Tela que substitui a casca (erro, 404) chama o mesmo hook no próprio `<main>`. O `<main>` não tem anel de foco próprio (não é um controle). O primeiro item da área autenticada é o `SkipLink` ("Pular para o conteúdo", `nav.skipToContent`): não coloque nada focável antes dele.
- **Devolver o foco ao fechar:** `DialogContent`, `SheetContent` e a busca rápida só devolvem o foco ao botão de origem se `focusAlreadyMoved()` (`lib/focus.ts`) for falso, para não tirá-lo do conteúdo que uma navegação acabou de focar. Diálogo ou gaveta novos usam esses componentes e herdam a regra.
- **Texto do usuário** (título, login, nome e valor de campo) quebra linha com `wrap-anywhere`, nunca `truncate` nem largura solta. As barras lateral e superior são fixas; o `scroll-padding-top` de `index.css` evita que o foco fique sob a superior.

## Internacionalização

- **Todo texto visível** passa por `useTranslation()` / `t('area.chave')` — nunca string literal no JSX (inclusive `aria-label`, `title`, mensagens de erro e toasts).
- As chaves são tipadas a partir de `i18n/locales/pt-BR.json` (`i18n/i18next.d.ts`): chave inexistente é erro de compilação.
- Hoje só existe `pt-BR`. Inglês e espanhol entram depois da consolidação da interface web (ver [web-interface](../capabilities/web-interface/README.md)); adicioná-los = novo arquivo em `locales/` + registro em `i18n/index.ts`.

## Dados da API

- Toda chamada passa pelo cliente tipado (`api/client.ts`), gerado do contrato [`docs/reference/openapi.json`](../reference/openapi.json). Não escreva `fetch` manual nem tipos de DTO à mão.
- **Mudou um endpoint, DTO ou metadado de resposta na API? Regenerar e commitar o contrato e os tipos na mesma entrega é obrigatório** (procedimento em [docs/reference/README.md](../reference/README.md); decisão em [ADR-0004](../decisions/ADR-0004-versioned-openapi-contract.md)). O teste do backend e o CI do frontend falham se `docs/reference/openapi.json` ou `schema.d.ts` ficarem desatualizados — e um plano que toque a API deve listar o contrato em `Documentation Updates`.
- Leitura de dados via TanStack Query (cache, loading e erro tratados de forma uniforme).
- **Todo envio disparado pela pessoa passa por `useSingleFlight`** (`lib/use-single-flight.ts`): formulários, confirmações e botões que gravam ou encerram sessão. Desabilitar o botão e olhar `isPending` não bastam, porque esse estado só muda na renderização seguinte e dois disparos podem chegar antes dela. Teste com os dois cliques dentro do mesmo `act` (`fireEvent`, não `userEvent.dblClick`, que renderiza entre um e outro).

## Formulários

- React Hook Form + Zod, com `zodResolver`. O schema vive em uma função que recebe `t` (`loginSchema(t)`, em `features/auth/auth-schemas.ts`), para que as mensagens de validação saiam do arquivo de tradução; o formulário o memoiza com `useMemo(() => schema(t), [t])`.
- O schema **espelha as regras da API** (por exemplo, senha ≥ 8 caracteres), mas a API continua sendo a autoridade: falhas vindas dela são mapeadas por tipo (`AuthFailure`) para um texto traduzido, nunca exibindo a mensagem crua do servidor.
- Use `FormField` (rótulo + controle + erro ligados por ARIA) com `Input`, e `Alert` para avisos do formulário como um todo; o erro de um **envio recusado** usa `ErrorAlert` (ver [Telas, erros e foco](#telas-erros-e-foco)). Campos de senha usam `autoComplete` correto (`current-password`/`new-password`).
- **Formulário dentro de um diálogo aberto de outro formulário:** o `onSubmit` do de dentro precisa de `preventDefault()` e `stopPropagation()`. O React propaga o `submit` pela árvore de componentes, mesmo com o diálogo num portal, e o formulário de fora seria enviado junto (ver `PasswordGeneratorDialog`).
- Caixa de marcação: `CheckboxField` (`components/ui/`). Campo numérico que aceita vazio com significado próprio usa texto com `inputMode="numeric"`, não `type="number"` (que devolve vazio para o que não entende).

## Sessão e rotas protegidas

A sessão é gerenciada pela API ([ADR-0006](../decisions/ADR-0006-backend-managed-sessions.md)); o cliente só guarda o access token, **em memória**.

- O access token (e o usuário carregado) vive em `features/auth/session-store.ts`, **sem persistência**: nunca vá para `localStorage`/`sessionStorage`, nem para estado de componente ou URL. O refresh token é um cookie `HttpOnly` que o script não enxerga.
- O ciclo de vida (restauração por refresh ao abrir a aplicação, renovação com **uma única chamada em andamento por aba**, descarte da resposta de um refresh que chega depois do fim da sessão, verificação de troca de conta, logout real) fica em `features/auth/session.ts`; `SessionController` o aciona (restauração, renovação antes do vencimento, limpeza do cache). Não chame `/auth/refresh`, `/auth/logout` nem `/auth/logout-all` fora desse módulo (`logoutAllSessions()` é o "sair de todos os dispositivos"; só `'server'`, isto é, um `204`, permite afirmar que as outras sessões caíram).
- **Rota por perfil:** telas só do `Admin` ficam sob `RequireAdmin` (dentro de `RequireAuth`), e o item de navegação delas também segue o perfil. O perfil é o de `GET /auth/me` (nunca um dado guardado no navegador), e **perfil desconhecido não é nenhum dos dois**: a guarda espera. Isso só reflete o controle de acesso; quem decide é a API.
- Quem precisa estar logado fica sob a rota `RequireAuth` (`features/auth/guards.tsx`, que espera a restauração da sessão antes de decidir e, no vencimento do token, espera um refresh em andamento antes de encerrar a sessão); telas só para visitantes ficam sob `GuestOnly`. Rotas novas entram em `app/routes.tsx`.
- Chamadas à API usam sempre o cliente tipado (`api/client.ts`): ele anexa o `Authorization`, renova o token se estiver para vencer e, ao receber 401, renova a sessão e **repete a chamada uma vez**; um 401 que persiste encerra a sessão (sem laço). Não monte o cabeçalho à mão, e não trate 401 nas telas. Endpoints anônimos (e o refresh) ficam na lista `PUBLIC_PATHS`; um endpoint anônimo novo entra nela. As chamadas que usam o cookie de refresh (`login`, `refresh`, `logout`) passam `credentials: 'include'` (web e API são origens diferentes).
- O usuário da sessão vem de `useCurrentUser()` (carregado sob demanda do store, e conferido a cada renovação). Consultas ao TanStack Query **não** incluem o token na chave: o `SessionController` esvazia o cache quando a sessão termina ou a **conta muda**, e só então — renovar o token da mesma conta não limpa nada.
- Depois do login, `loginRedirectTarget` (`features/auth/redirect.ts`) devolve o destino guardado pelo `RequireAuth`, só se for um caminho interno.

## Segredos e dados sensíveis

Regras para qualquer tela que exiba ou manipule uma senha (decisão no [ADR-0007](../decisions/ADR-0007-web-client-secret-handling.md)):

- **Só na memória da aba:** a senha nunca vai para `localStorage`, `sessionStorage`, URL, título da página nem `console.*`; rascunhos de formulário não são persistidos.
- **Consultas que trazem senha usam `gcTime: 0`** e são buscadas na hora (`useEntry`/`useEntryForEdit`/`useHistory` em `features/vault/vault-queries.ts`; a edição tem chave própria, para não herdar o cache do detalhe); a camada de acesso (`vault-api.ts`) devolve das mutações **só o `id`**, e as mutações usam `gcTime: 0`. Nunca grave um detalhe com senha no cache (`setQueryData`).
- **Mostrar um segredo** com `SecretValue` (oculto por padrão; `useReveal` oculta sozinho em 30 s, ao ocultar a aba e ao sair da tela) e **copiar** com `CopyButton`, que usa `lib/secret-clipboard.ts` (limpeza em 20 s; limpa no logout, na expiração e na troca de conta, na hora se a janela tem foco). Não chame `navigator.clipboard` direto para segredos.
- **Campos de senha de dados do cofre** usam `autoComplete="new-password"` (`PasswordInput`) e os demais `autoComplete="off"`: a senha de uma entrada não é credencial do Keytography.
- **Valores do usuário como texto:** nada de `dangerouslySetInnerHTML` nem link automático.
- **Gerador de senha** (`PasswordGeneratorDialog`): única mutação que devolve o segredo ([ADR-0007](../decisions/ADR-0007-web-client-secret-handling.md), item 9). O valor fica no estado do corpo do diálogo (desmontado ao fechar), com `gcTime: 0` e `reset()`; cada geração nova começa oculta; só o clique em "Usar esta senha" leva o valor ao formulário.
- **Ação irreversível** pede confirmação digitada (`ConfirmPermanentDeleteDialog` sobre o primitivo `ui/dialog`); ação reversível que tira algo da vista pede confirmação direta (`ConfirmMoveToTrashDialog`); o botão de qualquer mutação fica desabilitado enquanto ela voa.
- **Um refetch que falha não apaga o que já está na tela:** trate erro de carregamento só quando NÃO há dado (`!query.data`), nunca por `isError` sozinho.
- Um `401` do cofre que o cliente de sessão não explica (conta ainda por conferir, refresh sem resposta) avisa que nada foi feito (`features/vault/vault-feedback.ts`); se a sessão terminou ou a conta trocou, valem os avisos do cliente.
- Os testes das telas do cofre usam `features/vault/vault-test-support.ts` (`renderVault`, entradas de exemplo) sobre `renderRoutes` e `stubApi`; cada invariante é provada observando o teste falhar sem o comportamento.

## Testes

- Vitest + React Testing Library. Consultar elementos **por papel e nome acessível** (`getByRole('button', { name })`), usando os textos do `pt-BR.json` (não duplique strings no teste).
- Mockar a rede com `vi.stubGlobal('fetch', ...)`; nunca depender de API rodando. Para fluxos com rotas e API, use os auxiliares de `src/test/` — `renderRoutes` (`render.tsx`; por padrão a aba já restaurou a sessão, `{ restored: false }` testa a restauração), `stubApi` por rota, `signInForTest` e `REFRESHED` (`api-stub.ts`) — e renderize a árvore real de `app/routes.tsx`. O `setup.ts` reinicia o store da sessão, os avisos e o estado de módulo (chamadas em voo) a cada teste.
- Comportamento visual que depende de CSS real (contraste, breakpoints, animações) não roda no jsdom — é verificado manualmente no navegador e registrado no PR.

## Acessibilidade mínima

Elementos interativos com nome acessível (`aria-label` traduzido quando só há ícone), navegação por teclado funcional, foco visível (anel global em `index.css` usando `--ring` = `accent-ink`, com contraste ≥ 3:1 garantido pela guarda de contraste), foco devolvido ao fechar um diálogo, ícones decorativos com `aria-hidden`, e primitivos do Radix para diálogo/drawer (foco preso, `Esc`, ARIA).

## Notas de manutenção

- `openapi-typescript` ainda declara `typescript@^5` como peer; o `package.json` tem um `overrides` escopado a esse pacote apontando para o TypeScript do projeto (a saída gerada é só um `.d.ts`, validado pelo `tsc`). Remover o override quando o pacote suportar TypeScript 6.
- O linter é o `oxlint` (padrão do template do Vite); formatação com Prettier (`npm run format`).
