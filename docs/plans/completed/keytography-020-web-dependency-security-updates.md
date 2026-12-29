---
id: keytography-020
status: completed
type: fix
requires_pull_request: true
expected_version_impact: patch
actual_version_impact: patch
priority: medium
sequence: 21
depends_on: []
authorized_capabilities: []
decision_records: []
validation:
  - "web/: npm audit, npm test, lint, format:check e build"
  - "dotnet test (governança documental)"
  - "verificação manual no navegador: entrar, listar e salvar uma entrada, com o servidor de desenvolvimento"
documentation_updates:
  - README.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Atualizar as dependências da interface web com avisos de segurança

## Objective

Zerar os avisos altos e críticos do `npm audit` em `web/` atualizando as dependências afetadas **dentro das faixas já aceitas** no `package.json`, sem mudar comportamento da interface.

## Context

Em 2026-12-29, `npm audit` em `web/` apontava 5 pacotes com aviso (4 altos e 1 crítico), todos com correção disponível por `npm audit fix`:

- `react-router` (dependência de execução): os avisos descritos são de renderização no servidor, que a interface (SPA) não usa.
- `zod` (dependência de execução): consumo de memória ao validar coleções grandes com restrição.
- `vite` (ferramenta de desenvolvimento e build): o aviso crítico é o servidor de desenvolvimento acessível pela rede.
- `undici` e `parse5` (só entram pelo `jsdom`, nos testes): avisos de negação de serviço e de validação de TLS (`undici`) e de análise de HTML (`parse5`).

Nenhum deles é explorável em produção do jeito que a interface roda hoje, mas deixá-los acumular esconde avisos novos e torna a próxima atualização maior. Ordem decidida no [ROADMAP](../../ROADMAP.md): é o primeiro passo depois da consolidação da interface web (`keytography-014`), antes do acabamento de acessibilidade. Independe de código de tela.

## Scope

- Rodar `npm audit fix` em `web/` e conferir o que mudou em `package-lock.json` (e em `package.json`, se uma faixa precisar subir dentro da mesma versão maior).
- Rodar toda a validação (testes, lint, formatação, build) e conferir no navegador o fluxo principal com o servidor de desenvolvimento.
- Registrar no `Outcome` as versões antes e depois, o resultado final do `npm audit` e a variação do bundle.
- Se sobrar algum aviso sem correção dentro das faixas, registrá-lo em `Known Limitations` com o motivo.

## Out Of Scope

- Qualquer salto de versão maior (por exemplo, trocar a versão maior de `react-router`, `vite` ou `zod`): para e volta ao usuário, porque o `AGENTS.md` pede aprovação para mudar dependências estratégicas.
- Dependências do backend (.NET).
- Mudanças de código da interface, a não ser o mínimo para uma atualização compatível (cada uma registrada em `Implementation Clarifications`).
- Configurar `npm audit` ou verificação de dependências no CI (candidato a plano próprio).

## Approval

Em 2026-12-29 o usuário aprovou a ativação e a implementação deste plano ("Merge realizado, vamos à ativação e implementação do `020`"), com o escopo e as decisões 1 a 4 combinadas ao criá-lo em 2026-12-29 (dois planos, 020 antes do 021, só atualizações dentro das faixas atuais, ids 020 e 021). A seção `Invariants And Failure Modes` já constava do plano no [PR #59](https://github.com/0tter-Dev/Keytography/pull/59), que o usuário mergeou antes desta aprovação; o plano não toca nenhuma área sensível do `AGENTS.md`, então não há Design Gate adicional.

## Acceptance Criteria

- `npm audit` em `web/` não lista avisos altos nem críticos, ou cada um que restar está justificado em `Known Limitations`.
- Nenhuma dependência muda de versão maior; o `package.json` só muda se uma faixa tiver de subir dentro da mesma versão maior.
- `npm test`, `lint`, `format:check` e `build` passam, com o mesmo número de testes de antes.
- O bundle de produção não cresce de forma relevante (variação registrada no `Outcome`).
- No navegador, entrar, listar, criar e salvar uma entrada funcionam com o servidor de desenvolvimento.
- O `README.md` da raiz continua correto (Stack, Quick Start), ou o plano registra que não muda.
- O CI permanece verde.

## Validation

- `npm audit`, `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test` para a governança documental.
- Verificação manual no navegador, com banco descartável: entrar, listar, criar e salvar uma entrada; o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Mesmo comportamento:** nenhuma tela, texto ou contrato muda; a suíte existente passa sem alteração de teste.
2. **Só dentro das faixas aceitas:** nenhuma versão maior é trocada sem aprovação do usuário.
3. **Lockfile reproduzível:** `npm ci` com o `package-lock.json` novo instala o mesmo que o ambiente do autor.

Modos de falha:

- **Atualização compatível que quebra um teste ou o build:** reverter aquela dependência, registrar o motivo em `Known Limitations` e não ajustar o teste para passar.
- **Aviso sem correção dentro da faixa:** não forçar `npm audit fix --force`; registrar e voltar ao usuário.
- **Conflito de peer dependency:** parar e registrar, sem `--legacy-peer-deps`.
- **Aviso novo que aparece depois da atualização:** tratar com a mesma regra, sem ampliar o escopo em silêncio.

## Known Limitations

Nenhuma conhecida até aqui.

## Implementation Clarifications

Registradas na implementação (2026-12-29), dentro do escopo aprovado; a revisão do PR é a aprovação delas:

1. **Os 5 pacotes eram `parse5`, `react-router`, `undici`, `vite` e `zod`:** o `parse5` (que só entra pelo `jsdom`) não estava na lista do `Context`, escrita antes do relatório completo do `npm audit`.
2. **`entities` 8.1.0 → 9.0.0:** é uma dependência indireta (do `parse5`, só nos testes) e a versão maior veio porque o novo `parse5` a declara; nenhuma dependência direta mudou de versão maior e o `package.json` não mudou. Registrado por tocar o critério "nenhuma versão maior".
3. **Só o `package-lock.json` mudou** (145 inserções e 102 remoções); as versões diretas ficaram dentro das faixas já aceitas.
4. **Ambiente de verificação:** a API local só lê os segredos de usuário (`Jwt:Key`) com `ASPNETCORE_ENVIRONMENT=Development`; não é mudança desta entrega.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Sem avisos altos ou críticos | `npm audit` | antes da atualização listava 5 pacotes (4 altos, 1 crítico: caso negativo); depois, 0 |
| Mesmo comportamento | suíte web inteira, sem alteração de teste (698 testes) | não se aplica |
| Faixas respeitadas | `package.json` sem diff; lockfile sem salto de versão maior em dependência direta | não se aplica |
| Lockfile reproduzível | `npm ci` seguido de `npm audit` com 0 avisos | não se aplica |
| Fluxo principal no navegador | verificação manual | não se aplica |

## Verificação manual

Em 2026-12-29, API e servidor de desenvolvimento (Vite 8.4.6) locais, banco descartável apagado ao final e processos parados: entrar com a conta de teste (a sessão foi restaurada ao recarregar), abrir **Nova entrada**, salvar (aviso "Entrada salva.", título de aba genérico) e ver a entrada na lista; o console só mostrou o 401 esperado do refresh antes do login.

## Documentation Updates

- `README.md` (raiz): constatação deliberada de que não muda; o Stack não cita versões e os comandos do Quick Start são os mesmos.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.
- Capabilities: nenhuma (nenhum comportamento muda); `authorized_capabilities` vazio.

## Outcome

Entregue em 2026-12-29 pelo [PR #60](https://github.com/0tter-Dev/Keytography/pull/60), mergeado na `main` com squash (`0855e70`; aprovado antes do merge). Commit da branch: `36059ec`. O plano foi criado no [PR #59](https://github.com/0tter-Dev/Keytography/pull/59) e ativado e implementado no mesmo PR #60.

**Impacto de versão:** `patch`, como previsto.

**Entregue:** `npm audit fix` dentro das faixas do `package.json` (que não mudou); só o `package-lock.json` foi alterado. Versões: `react-router` 8.4.0 → 8.5.5, `zod` 4.6.5 → 4.6.7, `vite` 8.3.2 → 8.4.6 e, só nos testes, `undici` 8.11.2 → 8.14.1 e `parse5` 8.0.1 → 8.1.1; entre as indiretas, `entities` 8.1.0 → 9.0.0 (versão maior indireta, trazida pelo `parse5`; nenhuma dependência direta mudou de versão maior). O `npm audit` passou de 5 pacotes com aviso (4 altos e 1 crítico) para 0, também depois de `npm ci`.

**Validação:** 698 testes web (o mesmo número de antes) e 194 de backend, repetidos na `main` depois do merge; `tsc`, lint, `format:check` e build sem erros (permanece o aviso de bundle acima de 500 kB); CI verde no PR e na `main`. O bundle foi de 742,65 kB (226,09 kB comprimido) para 738,58 kB (226,82 kB).

**Verificação manual:** com o servidor de desenvolvimento novo (Vite 8.4.6), entrar, restaurar a sessão ao recarregar, abrir **Nova entrada**, salvar (aviso "Entrada salva.", título de aba genérico) e ver a entrada na lista; o console só mostrou o 401 esperado antes do login. Banco descartável apagado e processos parados ao final.

**Auditoria:** não há registro de rodada de `project-audit` sobre o PR #60.

**Correção no fechamento:** as datas do `Approval`, de `Implementation Clarifications` e de `Verificação manual` estavam como 2026-12-30; o correto é 2026-12-29 (dia da criação do plano, da aprovação e do merge).

**Limitações:** nenhuma. Os avisos de dependências voltam a aparecer com o tempo; a verificação automática no CI (`npm audit`) continua fora do escopo e sem plano.
