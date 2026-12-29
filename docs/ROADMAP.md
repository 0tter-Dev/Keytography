# Roadmap

Índice compacto e ordenado do trabalho futuro. Cada linha linka para o plano com o detalhe real — este arquivo nunca carrega a narrativa completa.

`keytography-001` a `keytography-006` foram concluídos — ver [docs/plans/completed/](./plans/completed/) — e fecham o roadmap original das 4 capabilities definidas no `PROJECT-BRIEF.md` (autenticação, cofre, avaliação e geração de senha). `keytography-007` (fundação da interface web), `keytography-008` (UI de autenticação), `keytography-015` (governança automatizada), `keytography-016` (sessões gerenciadas pelo backend), `keytography-017` (sessão com refresh e logout real na interface web), `keytography-009` (UI de cofre), `keytography-010` (UI de avaliação de força), `keytography-011` (UI de geração de senha), `keytography-012` (configurações de conta e troca de senha autenticada), `keytography-013` (supervisão mínima do Admin), `keytography-018` (preferências de aparência), `keytography-019` (busca rápida e atalhos de teclado) e `keytography-014` (polimento visual, responsividade e acessibilidade) também estão concluídos.

## Interface Web (fase atual)

Decidido em 2026-10-01/02: React + TypeScript + Vite (ver [PROJECT-ARCHITECTURE.md](./PROJECT-ARCHITECTURE.md#selected-technology-direction)). A interface web é construída, consolidada e evoluída antes de qualquer portabilidade para Mobile/Desktop (ver [web-interface](./capabilities/web-interface/README.md)).

Com o `keytography-014` a interface web está consolidada para esta fase; restam só os dois planos de acabamento abaixo. Mobile/Desktop e o i18n `en`/`es` (abaixo) podem ser planejados a partir daqui.

| Priority | Item | Notes |
| --- | --- | --- |
| medium | Atualizar as dependências da interface web com avisos de segurança | [keytography-020](./plans/backlog/keytography-020-web-dependency-security-updates.md) — backlog; sem dependências |
| medium | Acabamento de acessibilidade da interface web | [keytography-021](./plans/backlog/keytography-021-web-accessibility-finishing.md) — backlog; depende de keytography-014, 020 |

`keytography-007` foi concluído em 2026-10-03, `keytography-008` em 2026-10-04, `keytography-016` em 2026-10-06, `keytography-017` em 2026-10-19, `keytography-009` em 2026-10-23, `keytography-010` em 2026-12-10, `keytography-011` em 2026-12-12, `keytography-012` em 2026-12-13, `keytography-013` em 2026-12-14 e `keytography-018` e `keytography-019` em 2026-12-16 e `keytography-014` em 2026-12-18 (a interface web usa as sessões gerenciadas pelo backend — ver [ADR-0006](./decisions/ADR-0006-backend-managed-sessions.md)). Os planos em `backlog` permanecem assim — promoção para `active` exige aprovação explícita do usuário, registrada no corpo do plano correspondente (ver `docs/plans/README.md`).

## Próximos passos (ordem acordada em 2026-12-25)

Com a interface web consolidada (`keytography-014`), esta é a ordem combinada para seguir. **Só a etapa 1 já tem planos, e em `backlog`:** as demais ainda não são plano; cada uma vira plano pelo `project-plans` e só passa a `active` com aprovação explícita. Etapas que toquem autenticação, segredos ou rede passam pelo [Design Gate](./plans/README.md#design-gate).

1. **Acabamento da interface web** (dois planos em `backlog`: [020](./plans/backlog/keytography-020-web-dependency-security-updates.md), as dependências com avisos de segurança, e [021](./plans/backlog/keytography-021-web-accessibility-finishing.md), a acessibilidade): foco depois de navegar entre telas (link "pular para o conteúdo" e foco no conteúdo a cada troca de tela); as verificações que o `014` deixou só em teste (tela de erro de renderização, `prefers-reduced-motion` emulado, cadastro, cópia da senha e troca de preferência só pelo teclado); e a atualização das dependências com avisos no `npm audit` (`react-router`, `zod`, `vite` e `undici`).
2. **Escolher o caminho seguinte**, depois da etapa 1:
   - **Produção** (recomendado primeiro: é o que mais pesa para um gerenciador de senhas): envio real de e-mail (hoje a API só registra no log o token de verificação e de redefinição de senha) e implantação (hospedagem, HTTPS, CORS, segredos, backup do banco).
   - **Plataformas:** i18n `en`/`es` e, depois, Mobile e Desktop.
3. **Sem urgência, dependem de decisão de produto:** as ideias de "Evolução futura" abaixo e as limitações aceitas da supervisão do Admin (trilha de auditoria, perfil gravado no access token até ele vencer, detalhe de entrada na lixeira por endereço).

Em aberto, sem ordem: dividir o bundle por rota (hoje cerca de 743 kB, adiado de propósito) e uma rodada de `project-audit` sobre a interface web inteira.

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
