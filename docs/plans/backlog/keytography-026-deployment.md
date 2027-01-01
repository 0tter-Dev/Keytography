---
id: keytography-026
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: high
sequence: 27
depends_on: [keytography-022, keytography-024, keytography-025]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "dotnet test (governança documental) e web/: npm test, lint, format:check e build"
  - "CI: build das imagens e teste de fumaça da implantação"
  - "verificação manual: implantação local com Docker Compose e TLS interno em hosts .localhost, conferindo CORS, cookie, cabeçalhos, persistência e o procedimento do primeiro Admin"
documentation_updates:
  - README.md
  - SECURITY.md
  - docs/PROJECT-ARCHITECTURE.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/decisions/README.md
  - docs/guides/deployment.md
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Implantação com Docker Compose e HTTPS automático

## Objective

Poder colocar o Keytography no ar em um VPS com um comando reproduzível: imagens da API e da interface web, proxy com HTTPS automático, segredos fora do repositório e do código, persistência do banco, e um guia que leva uma pessoa do servidor vazio ao sistema funcionando, inclusive a criação segura do primeiro `Admin`.

## Context

O `022` deixou a API segura para produção e atrás de um proxy confiável, e o `024` trocou o log de tokens pelo envio real de e-mail (sem ele, uma implantação pública gravaria os tokens de verificação e de redefinição no log); este plano entrega o resto da infraestrutura. O [PROJECT-ARCHITECTURE.md](../../PROJECT-ARCHITECTURE.md) registra hoje a infraestrutura como "majoritariamente manual" e Docker apenas como candidato a uma fase futura; esta entrega **decide** essa fase (aprovado no planejamento, 2026-12-30: VPS, Docker Compose e proxy com HTTPS automático) e o documento é atualizado. A topologia é a do `ADR-0009` (`022`): `app.<domínio>` serve a interface e `api.<domínio>` a API, ambos no mesmo domínio registrável, porque o cookie de refresh é `SameSite=Strict` e a rota `/vault` da interface colide com a da API em um mesmo host.

O banco é SQLite com uma só instância (a DEK fica em cache no processo, ADR-0002): não há escala horizontal. O primeiro usuário cadastrado recebe `Admin` automaticamente e o `Admin` lê os cofres de todos (somente leitura): portanto, **quem cadastrar primeiro um sistema aberto à internet vira `Admin`**. O procedimento de implantação precisa criar o `Admin` antes de abrir o acesso público.

Toca segredos e rede (e, pelo risco acima, o controle de acesso entre perfis): passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Imagem da API** (`Dockerfile`, multi-estágio): usuário sem privilégio, sistema de arquivos somente leitura exceto o volume de dados, `HEALTHCHECK` em `/health`, nenhum segredo na imagem.
- **Imagem da interface**: build com `VITE_API_BASE_URL` como argumento (variável de build, não de execução), servida pelo proxy como arquivos estáticos.
- **`deploy/compose.yaml` + `Caddyfile`**: serviços `api` e `caddy` (proxy com certificados automáticos); só o proxy publica portas (80 e 443), a API não é alcançável direto; volume nomeado para os dados; `restart: unless-stopped`; rotação do log dos contêineres.
- **Proxy:** redireciona HTTP para HTTPS, envia à API `X-Forwarded-*` (rede declarada em `Proxy:KnownNetworks`, do `022`), serve a interface com *fallback* para `index.html`, `Cache-Control` imutável nos arquivos com hash e `no-cache` no `index.html`, HSTS, `Referrer-Policy: no-referrer`, `X-Content-Type-Options`, `frame-ancestors 'none'` e uma **CSP restritiva** para a interface (o script inline anti-flash do tema entra por hash calculado no build; qualquer `unsafe-inline` que o Radix exija em `style-src` fica registrado como limitação).
- **Segredos e configuração** por arquivo de ambiente fora do controle de versão (`deploy/.env.example` com valores fictícios e como gerar `Jwt__Key` e o par RSA da recuperação; inclui `Web__BaseUrl`, a origem `https` da interface usada nos links dos e-mails, igual ao item de `Cors__AllowedOrigins` da interface, exigida em `Production` pelo `025`), permissão restrita, nenhum valor no `compose.yaml`.
- **Guia `docs/guides/deployment.md`:** requisitos do VPS, DNS (`app.` e `api.`; domínio fora de sufixo público), firewall (só 80 e 443), `.env`, primeira subida, **criação do primeiro `Admin` antes de abrir ao público** (acesso por túnel ou restrição de origem durante a criação, e conferência de `GET /auth/me`), atualização, reversão, onde ficam os logs, os registros DNS de SPF, DKIM e DMARC do e-mail (`024`) e o aviso de **desativar o rastreamento de cliques** no provedor SMTP, que reescreveria os links dos e-mails e passaria o token (no fragmento) pelo servidor do provedor (`025`).
- **CI:** job que constrói as duas imagens e roda um **teste de fumaça** (compose com TLS interno em hosts `.localhost`): `/health`, redirecionamento para HTTPS, preflight de CORS da origem permitida e de uma não permitida, cabeçalhos, cookie de refresh `Secure`/`HttpOnly`/`SameSite=Strict`, e a API sem porta publicada.
- Atualizar `PROJECT-ARCHITECTURE.md` (infraestrutura decidida), `SECURITY.md` (escopo já não é "fase de planejamento", como reportar) e o `ADR-0009` do `022` se a implantação o ajustar (com aprovação).

## Out Of Scope

- Backup e restauração do banco (`027`).
- Entrega contínua (CD), registro de imagens, Kubernetes, várias instâncias, outro banco, Windows/IIS ou PaaS.
- Monitoramento, alertas, agregação de logs e *status page*.
- Escolher o provedor do VPS, registrar o domínio ou configurar o DNS (do usuário; o guia só orienta).
- Mudar a API, o contrato ou o modelo de sessão; um mecanismo no código para restringir o cadastro do primeiro `Admin` (ver `Known Limitations`).

## Approval

## Acceptance Criteria

- `docker compose config` valida e `docker compose up` sobe o sistema; `https://api.<host>/health` responde `200` por HTTPS e `http://` redireciona para `https://`.
- A API não responde em nenhuma porta do host além das do proxy; os contêineres rodam sem root.
- `docker history` e `docker inspect` das imagens não contêm `Jwt__Key`, a chave de recuperação, senha SMTP nem qualquer valor do `.env`.
- Preflight de CORS da origem da interface devolve `Access-Control-Allow-Origin` exato e `Access-Control-Allow-Credentials: true`; de outra origem não devolve cabeçalho de permissão.
- O cookie de refresh sai com `Secure`, `HttpOnly`, `SameSite=Strict` e `Path=/auth`; a interface entra, restaura a sessão com F5 e sai.
- Respostas da interface trazem a CSP e os cabeçalhos listados, e o console do navegador não mostra violações de CSP nas telas principais.
- Os dados sobrevivem a `docker compose down` e `up` (usuário e entrada criados continuam lá).
- O guia leva do servidor vazio ao sistema funcionando e inclui o passo do primeiro `Admin` com a conferência; foi seguido na verificação manual.
- O job de CI constrói as imagens e passa no teste de fumaça; o resto do CI permanece verde.
- `README.md`, `PROJECT-ARCHITECTURE.md` e `SECURITY.md` refletem o estado real.

## Validation

- `dotnet test` e as verificações de `web/`; o novo job de CI.
- Verificação manual local, com banco descartável e certificados internos do proxy (hosts `.localhost`), seguindo o guia; o resultado vai para o `Outcome`. **Uma implantação real em um VPS e domínio do usuário é verificação do usuário**, registrada no `Outcome` quando feita.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Nenhum segredo em imagem, repositório, log ou `compose.yaml`:** vêm só do arquivo de ambiente fora do controle de versão.
2. **A API só é alcançável pelo proxy:** sem porta publicada, e `Proxy:KnownNetworks` cobre só a rede do proxy.
3. **Tudo por HTTPS:** HTTP só redireciona; o cookie de sessão nunca trafega sem TLS.
4. **Mesmo site entre interface e API:** `app.` e `api.` no mesmo domínio registrável; `Cors:AllowedOrigins` contém exatamente a origem da interface.
5. **Os dados vivem no volume, não no contêiner:** recriar a imagem ou o contêiner não apaga o banco.
6. **O primeiro `Admin` é do dono:** o procedimento cria o `Admin` antes de o acesso ser aberto à internet e o confere; nenhum passo do guia deixa o cadastro aberto ao público antes disso.
7. **Uma única instância da API:** o `compose.yaml` não escala o serviço, e o guia diz por quê (DEK em memória, SQLite).
8. **A interface nunca é servida com um `VITE_API_BASE_URL` de desenvolvimento:** o build de produção exige o argumento.

Modos de falha:

- **DNS ainda não propagado ou porta 80 fechada:** o proxy não emite certificado; o guia diz como reconhecer (log do proxy) e não tem passo que contorne o TLS.
- **Limite de emissões do provedor de certificados:** o guia orienta a usar o ambiente de teste do provedor ao ensaiar, e nunca recriar o volume do proxy sem necessidade (perderia os certificados).
- **Disco cheio por log ou banco:** rotação de log do contêiner; o guia cita o monitoramento do disco como responsabilidade do operador.
- **Atualização com migração:** as migrações rodam na subida e não têm volta; o guia manda copiar o banco antes (e o `027` automatiza) e diz como voltar à imagem anterior só se a migração for compatível.
- **Reinício do servidor:** o proxy e a API sobem sozinhos; a DEK em cache se perde e as sessões pedem novo login (comportamento do ADR-0002/0006, não é falha).
- **Relógio do servidor errado:** certificados e JWT falham; o guia pede sincronização de horário no host.
- **Ordem de subida:** a API pode demorar a ficar saudável; o proxy responde `502` até lá, sem expor detalhe.
- **Segredo perdido ou trocado:** perder a chave de recuperação impede recuperar cofres de quem esqueceu a senha; trocar `Jwt__Key` derruba as sessões (o guia explica as duas coisas).
- **`AllowedHosts` restrito e o `HEALTHCHECK`:** a API só aceita o `Host` declarado (`022`); uma chamada a `localhost` receberia `400` e o contêiner ficaria `unhealthy`. O `HEALTHCHECK` e o teste de fumaça enviam o `Host` real (`api.<domínio>`).
- **Cabeçalhos de proxy forjados pela internet:** o cliente externo não chega à API sem passar pelo proxy, e o proxy sobrescreve `X-Forwarded-*`.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- **Janela do primeiro `Admin`:** a proteção é de procedimento (o guia), não de código; um mecanismo no código (por exemplo, restringir quem pode ser o primeiro `Admin`) mexe no controle de acesso entre perfis e exige plano próprio com aprovação.
- Instância única e SQLite: sem alta disponibilidade; a atualização tem uma pequena indisponibilidade.
- A CSP da interface pode exigir `unsafe-inline` em estilos por causa do Radix, se a verificação mostrar violação sem ele.
- Sem monitoramento nem alerta; a verificação em VPS real é do usuário.
- Um VPS comprometido expõe os segredos do `.env` e a memória do processo (DEKs em cache); o plano não defende contra isso.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| 1: sem segredo em imagem e `compose.yaml` | etapa do teste de fumaça (`docker history`, `docker inspect`, `grep` no `compose.yaml`) com valor sentinela | pôr o sentinela como `ENV` ou no `compose.yaml`: falha |
| 2: API só pelo proxy | teste de fumaça tenta a porta da API no host | publicar a porta: falha |
| 3: HTTPS | teste de fumaça: `http` redireciona; cookie `Secure` | remover o redirecionamento: falha |
| 4: CORS e mesmo site | teste de fumaça com preflight das duas origens | `Cors:AllowedOrigins` errado: falha |
| 5: persistência | teste de fumaça: cria dados, `down`, `up`, confere | volume anônimo: dados somem, falha |
| 6: primeiro `Admin` | verificação manual seguindo o guia (cadastro, `GET /auth/me`) | não se aplica (procedimento) |
| 7: instância única | conferência do `compose.yaml` no teste de fumaça (`replicas` ausente) | acrescentar `replicas: 2`: falha |
| 8: build da interface | teste do build sem o argumento | build sem erro com o padrão de desenvolvimento: falha |
| CSP e cabeçalhos | teste de fumaça nos cabeçalhos + console do navegador na verificação manual | afrouxar a CSP: falha |
| Não rodar como root | teste de fumaça (`id` no contêiner) | remover `USER`: falha |
| `HEALTHCHECK` com `AllowedHosts` restrito | teste de fumaça: o contêiner da API fica `healthy` | chamar `localhost` sem o `Host` real: `400`, contêiner `unhealthy`, falha |

## Documentation Updates

- `docs/guides/deployment.md`: guia novo da implantação, do primeiro `Admin`, da atualização e do DNS de e-mail.
- `docs/PROJECT-ARCHITECTURE.md`: infraestrutura e a decisão de Docker Compose, VPS e proxy.
- `SECURITY.md`: escopo atual e como reportar vulnerabilidade.
- `docs/capabilities/authentication-and-users/README.md` e `docs/capabilities/web-interface/README.md`: topologia, `VITE_API_BASE_URL` de produção e CSP.
- `docs/decisions/README.md`: ajuste do `ADR-0009`, se houver.
- `README.md` (raiz): Quick Start (implantação), Current Scope e Stack (Docker, proxy).
- `docs/guides/running-locally.md`: ponteiro para o guia de implantação.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
