# Roadmap

Índice compacto e ordenado do trabalho futuro. Cada linha linka para o plano com o detalhe real — este arquivo nunca carrega a narrativa completa.

`keytography-001` a `keytography-006` foram concluídos — ver [docs/plans/completed/](./plans/completed/) — e fecham o roadmap original das 4 capabilities definidas no `PROJECT-BRIEF.md` (autenticação, cofre, avaliação e geração de senha). `keytography-007` (fundação da interface web), `keytography-008` (UI de autenticação), `keytography-015` (governança automatizada), `keytography-016` (sessões gerenciadas pelo backend), `keytography-017` (sessão com refresh e logout real na interface web), `keytography-009` (UI de cofre), `keytography-010` (UI de avaliação de força), `keytography-011` (UI de geração de senha), `keytography-012` (configurações de conta e troca de senha autenticada), `keytography-013` (supervisão mínima do Admin) e `keytography-018` (preferências de aparência) também estão concluídos.

## Interface Web (fase atual)

Decidido em 2026-10-01/02: React + TypeScript + Vite (ver [PROJECT-ARCHITECTURE.md](./PROJECT-ARCHITECTURE.md#selected-technology-direction)). A interface web é construída, consolidada e evoluída antes de qualquer portabilidade para Mobile/Desktop (ver [web-interface](./capabilities/web-interface/README.md)).

| Priority | Item | Notes |
| --- | --- | --- |
| medium | Busca rápida do cofre e atalhos de teclado | [keytography-019](./plans/review/keytography-019-web-quick-search-and-shortcuts.md) — em revisão; depende de keytography-009, 018 |
| medium | Polimento visual, responsividade e acessibilidade | [keytography-014](./plans/backlog/keytography-014-web-visual-polish-and-interactions.md) — depende de keytography-010, 011, 012, 013, 018, 019 |

`keytography-007` foi concluído em 2026-10-03, `keytography-008` em 2026-10-04, `keytography-016` em 2026-10-06, `keytography-017` em 2026-10-19, `keytography-009` em 2026-10-23, `keytography-010` em 2026-12-10, `keytography-011` em 2026-12-12, `keytography-012` em 2026-12-13, `keytography-013` em 2026-12-14 e `keytography-018` em 2026-12-16 (a interface web usa as sessões gerenciadas pelo backend — ver [ADR-0006](./decisions/ADR-0006-backend-managed-sessions.md)). Os planos em `backlog` permanecem assim — promoção para `active` exige aprovação explícita do usuário, registrada no corpo do plano correspondente (ver `docs/plans/README.md`).

## Processo e governança

Melhorias do próprio fluxo de trabalho, independentes da interface web (nenhuma depende de `keytography-007` a `014`, `018` ou `019`).

Nenhum item aberto no momento. `keytography-015` (verificação automática de governança documental e de convenções de PR) está concluído.

## Evolução futura (não planejada ainda)

Ideias discutidas durante o planejamento da interface web, deliberadamente fora do escopo atual — ver [web-interface](./capabilities/web-interface/README.md#future-considerations) e [vault-entries](./capabilities/vault-entries/README.md) para o detalhe de cada uma:

- Mobile e Desktop (via .NET MAUI) — só começam após a consolidação da interface web.
- i18n (`en`, `es`) — após a consolidação da interface web, antes de Mobile/Desktop.
- Configurações de conta completas (nome de exibição editável, upload de imagem real).
- Painel de Admin completo (diretório de usuários, métricas/saúde do sistema).
- Cor de destaque customizada.
- Organização de entradas de cofre (tags, favoritos, grupos/subgrupos).
