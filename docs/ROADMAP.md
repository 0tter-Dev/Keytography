# Roadmap

Índice compacto e ordenado do trabalho futuro. Cada linha linka para o plano com o detalhe real — este arquivo nunca carrega a narrativa completa.

`keytography-001` a `keytography-006` foram concluídos — ver [docs/plans/completed/](./plans/completed/) — e fecham o roadmap original das 4 capabilities definidas no `PROJECT-BRIEF.md` (autenticação, cofre, avaliação e geração de senha). `keytography-007` (fundação da interface web), `keytography-008` (UI de autenticação), `keytography-015` (governança automatizada), `keytography-016` (sessões gerenciadas pelo backend), `keytography-017` (sessão com refresh e logout real na interface web), `keytography-009` (UI de cofre), `keytography-010` (UI de avaliação de força), `keytography-011` (UI de geração de senha), `keytography-012` (configurações de conta e troca de senha autenticada), `keytography-013` (supervisão mínima do Admin), `keytography-018` (preferências de aparência), `keytography-019` (busca rápida e atalhos de teclado), `keytography-014` (polimento visual, responsividade e acessibilidade), `keytography-020` (dependências da interface web com avisos de segurança) e `keytography-021` (acabamento de acessibilidade da interface web) também estão concluídos.

## Interface Web (fase atual)

Decidido em 2026-10-01/02: React + TypeScript + Vite (ver [PROJECT-ARCHITECTURE.md](./PROJECT-ARCHITECTURE.md#selected-technology-direction)). A interface web é construída, consolidada e evoluída antes de qualquer portabilidade para Mobile/Desktop (ver [web-interface](./capabilities/web-interface/README.md)).

Com o `keytography-014` a interface web está consolidada para esta fase, e os dois planos de acabamento (`keytography-020` e `keytography-021`) estão concluídos: nenhum plano de interface web está aberto. Mobile/Desktop e o i18n `en`/`es` (abaixo) podem ser planejados a partir daqui.

`keytography-007` foi concluído em 2026-10-03, `keytography-008` em 2026-10-04, `keytography-016` em 2026-10-06, `keytography-017` em 2026-10-19, `keytography-009` em 2026-10-23, `keytography-010` em 2026-12-10, `keytography-011` em 2026-12-12, `keytography-012` em 2026-12-13, `keytography-013` em 2026-12-14 e `keytography-018` e `keytography-019` em 2026-12-16 `keytography-014` em 2026-12-18, `keytography-020` em 2026-12-29 e `keytography-021` em 2026-12-30 (a interface web usa as sessões gerenciadas pelo backend — ver [ADR-0006](./decisions/ADR-0006-backend-managed-sessions.md)). Os planos em `backlog` permanecem assim — promoção para `active` exige aprovação explícita do usuário, registrada no corpo do plano correspondente (ver `docs/plans/README.md`).

## Próximos passos (ordem acordada em 2026-12-25)

Com a interface web consolidada (`keytography-014`), esta é a ordem combinada para seguir. **A etapa 1 está concluída e a etapa 2 (Produção, decidida em 2026-12-30) tem seis planos: o `022`, o `023` e o `024` estão concluídos, o `025` está em `review` e os outros dois em `backlog`:** as demais ainda não são plano; cada uma vira plano pelo `project-plans` e só passa a `active` com aprovação explícita. Etapas que toquem autenticação, segredos ou rede passam pelo [Design Gate](./plans/README.md#design-gate).

1. **Acabamento da interface web** (dois planos: [020](./plans/completed/keytography-020-web-dependency-security-updates.md), as dependências com avisos de segurança, concluído, e [021](./plans/completed/keytography-021-web-accessibility-finishing.md), a acessibilidade, concluído): foco depois de navegar entre telas (link "pular para o conteúdo" e foco no conteúdo a cada troca de tela); as verificações que o `014` deixou só em teste (tela de erro de renderização, `prefers-reduced-motion` emulado, cadastro, cópia da senha e troca de preferência só pelo teclado); e a atualização das dependências com avisos no `npm audit` (`react-router`, `zod`, `vite` e `undici`).
2. **Produção** (é o que mais pesa para um gerenciador de senhas): hoje a API só registra no log o token de verificação e de redefinição de senha, não limita tentativas e foi pensada só para desenvolvimento. Hospedagem decidida: VPS com Docker Compose e proxy com HTTPS automático, interface em `app.<domínio>` e API em `api.<domínio>` (mesmo site, por causa do cookie `SameSite=Strict`), e e-mail por SMTP. Seis planos, **nesta ordem** (cada um é um PR; todos, menos o 025, passam pelo Design Gate):
   1. [022](./plans/completed/keytography-022-api-production-hardening.md): endurecimento da API para produção (validação da configuração, proxy confiável, cookie sempre `Secure`, HSTS, cabeçalhos e `no-store`).
   2. [023](./plans/completed/keytography-023-auth-rate-limiting.md): limite de tentativas nos endpoints de autenticação (por endereço e por endereço + conta, `429`, mensagem na interface).
   3. [024](./plans/completed/keytography-024-real-email-delivery.md): envio real de e-mail por SMTP (MailKit) em segundo plano, reenvio da verificação e teto por conta.
   4. [025](./plans/review/keytography-025-web-email-links-and-resend.md): links nos e-mails (token no fragmento) e "Reenviar e-mail" na interface.
   5. [026](./plans/backlog/keytography-026-deployment.md): (depende também do 024 e do 025) implantação com Docker Compose, proxy com HTTPS automático, CSP, segredos e guia, incluindo a criação do primeiro `Admin` antes de abrir ao público.
   6. [027](./plans/backlog/keytography-027-database-backup-and-restore.md): backup cifrado do SQLite com retenção, e restauração testada que não reativa sessões nem tokens.
3. **Plataformas** (depois da Produção, ainda sem plano): i18n `en`/`es` e, depois, Mobile e Desktop.
4. **Sem urgência, dependem de decisão de produto:** as ideias de "Evolução futura" abaixo e as limitações aceitas da supervisão do Admin (trilha de auditoria, perfil gravado no access token até ele vencer, detalhe de entrada na lixeira por endereço).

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
