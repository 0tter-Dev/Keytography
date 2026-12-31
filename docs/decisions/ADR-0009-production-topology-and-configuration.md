# ADR-0009: Topologia e configuração de produção

## Context

Até a etapa Produção a API foi pensada só para desenvolvimento: `Jwt:Key` e `Recovery:PrivateKeyPem` eram conferidos apenas quanto à presença, o CORS tinha como padrão o servidor do Vite, `AllowedHosts` era `*`, a string de conexão era relativa, não havia tratamento de `X-Forwarded-*`, HSTS, cabeçalhos de segurança nem `Cache-Control` nas respostas com tokens e senhas, e o cookie de refresh só era `Secure` quando a requisição chegava em HTTPS ou quando `Sessions:ForceSecureCookie` estava ligado.

Duas restrições anteriores condicionam a topologia: o cookie de refresh é `SameSite=Strict` com `Path=/auth` ([ADR-0006](./ADR-0006-backend-managed-sessions.md)), e a rota `/vault` da interface web colide com a `/vault` da API quando as duas dividem o mesmo host.

Decisões confirmadas pelo usuário em 2026-12-30, no planejamento da etapa Produção, e a configuração final revisada com ele em 2026-12-31 (plano `keytography-022`). A implantação em si (contêineres, proxy, certificados) é do plano `keytography-026`.

## Decision

1. **Dois hosts no mesmo domínio registrável:** a interface em `app.<domínio>` e a API em `api.<domínio>`, nunca em caminhos de um mesmo host. Como são do mesmo *site*, o cookie `SameSite=Strict` do refresh continua sendo enviado pelo navegador. O cookie não tem atributo `Domain` (vale só para o host da API). `Cors:AllowedOrigins` contém exatamente a origem da interface. O domínio não pode estar sob um sufixo público compartilhado (por exemplo, um serviço de DNS dinâmico), onde `app.` e `api.` seriam sites diferentes.
2. **O TLS termina em um proxy reverso na frente da API.** A API não termina TLS e não redireciona HTTP para HTTPS (isso é do proxy).
3. **Em `Production` a API recusa subir** com configuração de desenvolvimento ou insegura. A falha acontece no início, a mensagem nomeia a chave e o motivo e **nunca** o valor:
   - `Jwt:Key` com pelo menos 32 bytes (UTF-8);
   - `Recovery:PrivateKeyPem` com a parte privada e RSA de pelo menos 2048 bits (a validação só lê a chave; o provedor e a criptografia não mudam);
   - `ConnectionStrings:Keytography` com `Data Source` em caminho absoluto (o `appsettings.json` traz o padrão relativo de desenvolvimento);
   - `Cors:AllowedOrigins` explícita, só origens absolutas `https`, sem curinga, caminho, consulta nem usuário;
   - `AllowedHosts` diferente de `*`;
   - a topologia do proxy declarada (item 4);
   - `Hsts:MaxAgeDays`, se informado, de 1 a 730.
   Qualquer exceção dentro de uma regra de validação conta como falha de configuração.
4. **Proxy declarado, nunca presumido:** em `Production` é obrigatório informar `Proxy:KnownNetworks` (redes CIDR do proxy) **ou** `Proxy:Direct=true` (API exposta sem proxy), nunca os dois. `X-Forwarded-For` e `X-Forwarded-Proto` só são honrados de quem estiver em `Proxy:KnownNetworks` (um salto, `ForwardLimit` 1; o loopback padrão do framework é descartado; uma rede `/0` é recusada). Uma conexão sem endereço remoto (socket Unix, servidor de teste) é tratada como não confiável e os cabeçalhos são descartados, porque o framework a trataria como confiável. Em `Proxy:Direct=true` os cabeçalhos são ignorados.
5. **O cookie de refresh é sempre `Secure` em `Production`**, mesmo que a requisição chegue como HTTP e que `Sessions:ForceSecureCookie` esteja desligado; vale também para o cookie que apaga a sessão no logout.
6. **HSTS** só em respostas HTTPS de `Production`, com `max-age` de `Hsts:MaxAgeDays` (padrão 30), **sem** `includeSubDomains` nem `preload`, por serem difíceis de desfazer. O framework já não o emite para `localhost`.
7. **Cabeçalhos em todas as respostas da API, em todos os ambientes:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` e `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`; mais `Cache-Control: no-store` em `/auth/*`, `/vault/*` e `/passwords/*`, que carregam tokens e senhas.
8. **Erro inesperado em `Production`** responde `500` genérico (sem mensagem, pilha nem configuração) por um tratador explícito; a exceção vai para o log.

## Consequences

- Quem implanta precisa declarar a configuração de produção; sem ela a API não sobe (e a mensagem diz o que falta). Em desenvolvimento nada novo é exigido.
- A validação é de formato e presença: não prova que o segredo é forte além do tamanho mínimo, nem que a chave de recuperação é a que cifrou o cofre existente, e não verifica se o proxy realmente termina o TLS.
- Não há rotação de `Jwt:Key` nem da chave de recuperação: trocar a primeira derruba as sessões; trocar a segunda exige reprocessar as cópias de recuperação (fora do escopo, ver [ADR-0001](./ADR-0001-vault-encryption-and-recovery.md)).
- Os cabeçalhos de segurança passam a existir também em desenvolvimento (`Cache-Control: no-store` nas rotas sensíveis inclusive); nenhum comportamento funcional muda.
- O `HEALTHCHECK` de um contêiner precisa enviar o `Host` declarado em `AllowedHosts` (o plano `keytography-026` trata isso).
- A interface web (cabeçalhos, CSP) é servida pelo proxy e fica fora desta decisão.

## Alternatives Considered

- **Interface e API em caminhos de um mesmo host:** rejeitada — a rota `/vault` da interface colide com a da API, e prefixar uma das duas muda contratos públicos.
- **Domínios distintos para interface e API:** rejeitada — o cookie `SameSite=Strict` não seria enviado em requisições entre sites diferentes; relaxar para `Lax` ou `None` enfraquece a proteção contra CSRF do refresh.
- **Forçar o cookie `Secure` só por `Sessions:ForceSecureCookie`:** rejeitada — depende de alguém lembrar de ligar; em `Production` a regra é fixa.
- **A API terminar o TLS (Kestrel com certificado):** rejeitada — duplica a gestão de certificados que o proxy já automatiza.
- **Honrar `X-Forwarded-*` de qualquer origem, ou só do loopback:** rejeitada — um cliente da internet forjaria o próprio endereço (que o limite de tentativas do plano `023` usa); o loopback não é a topologia de produção.
- **Validar só a presença dos segredos (como antes):** rejeitada — uma chave curta ou um PEM só com a parte pública subiria e falharia tarde.

## Canonical Links

- [docs/decisions/ADR-0006-backend-managed-sessions.md](./ADR-0006-backend-managed-sessions.md)
- [docs/decisions/ADR-0001-vault-encryption-and-recovery.md](./ADR-0001-vault-encryption-and-recovery.md)
- [docs/capabilities/authentication-and-users/README.md](../capabilities/authentication-and-users/README.md)
- [docs/guides/running-locally.md](../guides/running-locally.md#rodando-a-api-em-production)
- [docs/plans/README.md](../plans/README.md) (o plano `keytography-022` implementou esta decisão)
