---
id: keytography-020
status: backlog
type: fix
requires_pull_request: true
expected_version_impact: patch
actual_version_impact: pending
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

Em 2026-12-29, `npm audit` em `web/` apontava 5 avisos (4 altos e 1 crítico), todos com correção disponível por `npm audit fix`:

- `react-router` (dependência de execução): os avisos descritos são de renderização no servidor, que a interface (SPA) não usa.
- `zod` (dependência de execução): consumo de memória ao validar coleções grandes com restrição.
- `vite` (ferramenta de desenvolvimento e build): o aviso crítico é o servidor de desenvolvimento acessível pela rede.
- `undici` (só entra pelo `jsdom`, nos testes): vários avisos de negação de serviço e de validação de TLS.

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

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Sem avisos altos ou críticos | `npm audit` | antes da atualização lista 5 avisos (caso negativo, registrado no `Outcome`) |
| Mesmo comportamento | suíte web inteira, sem alteração de teste | não se aplica |
| Faixas respeitadas | diff de `package.json` e `package-lock.json` | não se aplica |
| Fluxo principal no navegador | verificação manual | não se aplica |

## Documentation Updates

- `README.md` (raiz): Stack e Quick Start; constatação deliberada de que não mudam, salvo se uma versão citada mudar.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.
- Capabilities: nenhuma (nenhum comportamento muda); `authorized_capabilities` vazio.

## Outcome
