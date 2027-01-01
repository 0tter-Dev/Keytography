# Rodando o backend localmente

## Purpose

Passos para compilar, testar e rodar o backend do Keytography localmente. São os mesmos comandos usados pelo CI (`.github/workflows/ci.yml`).

## Pré-requisitos

- .NET SDK 10 (a versão exata é fixada em [global.json](../../global.json)).
- Uma chave de assinatura JWT e um par de chaves RSA de recuperação configurados localmente via user-secrets (nunca commitados) — ver seções [Segredos locais (JWT)](#segredos-locais-jwt) e [Segredos locais (chave de recuperação do cofre)](#segredos-locais-chave-de-recuperação-do-cofre) abaixo. Sem isso, a API falha ao iniciar com um erro claro.

## Steps

1. Restaurar dependências:
   ```
   dotnet restore
   ```
2. Compilar a solução:
   ```
   dotnet build
   ```
3. Rodar os testes:
   ```
   dotnet test
   ```
4. Rodar a API (a partir da raiz do repositório):
   ```
   dotnet run --project src/Keytography.Api
   ```
   Na primeira execução, o banco SQLite (`keytography.db`, arquivo local não versionado) é criado automaticamente via migration do EF Core.
5. Verificar que a API está de pé:
   ```
   curl http://localhost:5247/health
   ```
   Deve retornar HTTP 200 com um corpo indicando `"status":"healthy"`, incluindo o check do banco de dados.

## Segredos locais (JWT)

A API usa JWT para autenticação (`keytography-002`). A chave de assinatura nunca é commitada — é configurada via [user-secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets) do .NET, a partir de `src/Keytography.Api`:

```
dotnet user-secrets set "Jwt:Key" "<uma string aleatória longa, ex.: gerada com openssl rand -base64 48>"
dotnet user-secrets set "Jwt:Issuer" "Keytography.Dev"
dotnet user-secrets set "Jwt:Audience" "Keytography.Dev"
```

Sem `Jwt:Key` configurado, a API lança uma exceção clara no startup em vez de subir silenciosamente insegura. Os testes automatizados (`dotnet test`) não precisam disso — usam uma chave de teste fixa via configuração isolada por teste.

## Sessões (`Sessions:*`)

Desde `keytography-016`, o login cria uma sessão no banco: o access token (JWT) é de vida curta e a renovação é feita por um cookie de refresh `HttpOnly` ([ADR-0006](../decisions/ADR-0006-backend-managed-sessions.md)). Os tempos têm padrões e podem ser ajustados por configuração (user-secrets, `appsettings` ou variáveis de ambiente como `Sessions__AccessTokenMinutes`):

| Chave | Padrão | O que controla |
| --- | --- | --- |
| `Sessions:AccessTokenMinutes` | 15 | vida do access token (JWT) |
| `Sessions:IdleHours` | 12 | expiração por inatividade (renovada a cada refresh; também o TTL da DEK em cache) |
| `Sessions:AbsoluteDays` | 7 | limite absoluto da sessão |
| `Sessions:RotationGraceSeconds` | 10 | janela em que o refresh token anterior ainda é aceito (requisições simultâneas) |
| `Sessions:MaxSessionsPerMember` | 5 | teto de sessões simultâneas de um `Member`, de 1 a 100 (a menos recentemente usada é encerrada ao passar dele) |
| `Sessions:MaxSessionsPerAdmin` | 10 | teto de sessões simultâneas de um `Admin`, de 1 a 100 |
| `Sessions:ForceSecureCookie` | `false` | marca o cookie de refresh como `Secure` mesmo em requisições HTTP, fora de `Production` (em `Production` ele é sempre `Secure`) |

Valores fora do intervalo aceito (todos de no mínimo 1, com tetos de 1 dia para o access token, 30 dias de inatividade, 365 dias absolutos e 5 minutos de tolerância) fazem a API falhar ao iniciar. Para testar a renovação sem esperar, use `Sessions__AccessTokenMinutes=1`. O CORS da API permite credenciais apenas para as origens listadas em `Cors:AllowedOrigins` (por padrão, o servidor do Vite em `localhost:5173`), e `refresh`/`logout` recusam (403) um `Origin` presente que não esteja nessa lista; quem decide se o cookie é enviado é o navegador (`SameSite=Strict`, host e `Path=/auth`); com `curl`, use um cookie jar (`-c` e `-b`).

### Verificando as sessões com curl

Roteiro repetível para conferir o modelo de sessão (`keytography-016`, [ADR-0006](../decisions/ADR-0006-backend-managed-sessions.md)) contra uma API de verdade, sem mexer no seu banco: use um banco descartável e um access token curto para ver a renovação rápido. Em um terminal POSIX (Git Bash, WSL, macOS, Linux), na raiz do repositório (o `dotnet run` pode abrir o navegador, pelo perfil de execução; basta fechá-lo):

```bash
# 1. API com banco descartável e access token de 1 minuto (deixe rodando; use outro terminal para o resto)
ConnectionStrings__Keytography="Data Source=keytography-manual.db" \
  Sessions__AccessTokenMinutes=1 dotnet run --project src/Keytography.Api
# (o banco é criado em src/Keytography.Api/keytography-manual.db, ignorado pelo git; apague-o ao terminar)
```

```bash
B=http://localhost:5247; J=/tmp/kt-jar.txt; H='content-type: application/json'
code() { curl -s -o /dev/null -w "%{http_code}\n" "$@"; }

# 2. Cadastro + verificação (em desenvolvimento o e-mail vai só para o log da API; o token está no link, depois de "#token=", e de novo numa linha própria)
curl -s -X POST $B/auth/register -H "$H" -d '{"login":"manual","email":"manual@example.test","password":"Senha-Manual-1"}'
curl -s -X POST $B/auth/verify-email -H "$H" -d '{"token":"<TOKEN DO LOG>"}'

# 3. Login (o cookie de refresh vai para o jar; o access token vem no corpo)
TOKEN=$(curl -s -c $J -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')
code $B/auth/me -H "Authorization: Bearer $TOKEN"            # esperado: 200
grep keytography_refresh $J                                    # cookie HttpOnly, Path=/auth

# 4. Refresh: rotaciona o cookie e devolve um novo access token
cp $J /tmp/kt-jar-old.txt
code -b $J -c $J -X POST $B/auth/refresh                       # esperado: 200
sleep 11                                                       # passa da tolerância de rotação (10 s)
code -b /tmp/kt-jar-old.txt -X POST $B/auth/refresh            # reuso do cookie antigo: 401 e a sessão é revogada
code $B/auth/me -H "Authorization: Bearer $TOKEN"              # esperado: 401 (sessão revogada na hora)

# 5. Logout, logout-all, CSRF e CORS
curl -s -c $J -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}' >/dev/null
code -b $J -X POST $B/auth/refresh -H 'Origin: http://evil.example'     # esperado: 403
code -b $J -c $J -X POST $B/auth/logout -H 'Origin: http://localhost:5173'  # esperado: 204
code -X POST $B/auth/logout                                    # esperado: 204 (idempotente)
code -X POST $B/auth/logout-all                                # esperado: 401 (exige access token)

# 6. Refreshes simultâneos com o mesmo cookie: todos 200, exatamente um cookie novo
curl -s -c $J -o /dev/null -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}'
for i in 1 2 3 4 5 6; do curl -s -b $J -o /dev/null -D /tmp/kt-h$i.txt -w "%{http_code}\n" -X POST $B/auth/refresh & done; wait
grep -il "set-cookie: keytography_refresh=[A-Za-z0-9_-]" /tmp/kt-h?.txt | wc -l   # esperado: 1

# 7. Novo login no mesmo navegador (mesmo cookie jar) substitui a sessão anterior (independe do passo 6)
OLD=$(curl -s -c $J -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')
NEW=$(curl -s -b $J -c $J -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')
code $B/auth/me -H "Authorization: Bearer $OLD"               # esperado: 401 (sessão substituída)
code $B/auth/me -H "Authorization: Bearer $NEW"               # esperado: 200
```

Registre no `Outcome` do plano o que foi executado e o resultado (ver [docs/plans/README.md](../plans/README.md#delivery-semantics)). Em PowerShell, use `curl.exe` e adapte `sed`/`grep`; a suíte automática (`dotnet test`) cobre os mesmos cenários.

## Segredos locais (chave de recuperação do cofre)

O esquema de criptografia do cofre (`keytography-003`, [ADR-0001](../decisions/ADR-0001-vault-encryption-and-recovery.md)) exige um par de chaves RSA-OAEP (mínimo 3072 bits) do sistema. A chave privada nunca é commitada — é configurada via user-secrets como PEM:

```
dotnet user-secrets set "Recovery:PrivateKeyPem" "$(openssl genrsa 3072 2>/dev/null || echo '<cole aqui o PEM gerado por outro meio>')"
```

Ou, sem `openssl`, gere via .NET (`RSA.Create(3072).ExportRSAPrivateKeyPem()`) em um script descartável e cole o resultado no comando acima. Sem `Recovery:PrivateKeyPem` configurado, a API lança uma exceção clara no startup. Os testes automatizados geram sua própria chave descartável a cada execução — não precisam desta configuração.

**Atenção:** esta é a chave mais sensível do sistema — quem a possui pode decifrar o cofre de qualquer usuário (ver "Consequences" no ADR-0001). Em ambiente local isso é aceitável; em `Production` a chave precisa ter a parte privada e pelo menos 2048 bits (a API recusa subir sem isso), e a proteção dela em produção fica com quem implanta (ver [Rodando a API em Production](#rodando-a-api-em-production)).

## Rodando a API em Production

Em `ASPNETCORE_ENVIRONMENT=Production` ([ADR-0009](../decisions/ADR-0009-production-topology-and-configuration.md), `keytography-022`) a API **recusa subir** com configuração de desenvolvimento ou insegura; a mensagem nomeia a chave e o motivo, nunca o valor. Em desenvolvimento nada disso é exigido.

| Chave | Exigência em `Production` |
| --- | --- |
| `Jwt:Key` | pelo menos 32 bytes |
| `Recovery:PrivateKeyPem` | PEM RSA com a parte privada e pelo menos 2048 bits |
| `ConnectionStrings:Keytography` | `Data Source` com caminho **absoluto** (o padrão relativo é só de desenvolvimento) |
| `Cors:AllowedOrigins` | lista explícita de origens `https` absolutas, sem curinga, caminho, consulta nem usuário (`Cors__AllowedOrigins__0=https://app.exemplo.com`) |
| `AllowedHosts` | nomes de host da API separados por `;`, nunca `*` |
| `Proxy:KnownNetworks` **ou** `Proxy:Direct` | as redes CIDR do proxy (`Proxy__KnownNetworks__0=172.16.0.0/12`; `/0` é recusado) **ou** `Proxy__Direct=true` (API exposta sem proxy, `X-Forwarded-*` ignorados); só um dos dois |
| `Hsts:MaxAgeDays` | opcional, de 1 a 730 (padrão 30); HSTS só em respostas HTTPS, sem `includeSubDomains` nem `preload` |
| `Email:*` | `Provider=Smtp`, com host, porta, `Security` em `StartTls` ou `SslOnConnect`, usuário, senha e remetente (tabela em [Envio de e-mail](#envio-de-e-mail-email)); o `Log` grava o token e não é aceito |
| `Web:BaseUrl` | origem `https` da interface (`Web__BaseUrl=https://app.exemplo.com`), **igual** a um item de `Cors:AllowedOrigins`; é o domínio dos links dos e-mails (ver [Envio de e-mail](#envio-de-e-mail-email)) |

Em `Production` o cookie de refresh é sempre `Secure`, o erro inesperado responde `500` genérico (a exceção vai para o log) e `X-Forwarded-For`/`-Proto` só são honrados de `Proxy:KnownNetworks`.

Para conferir localmente (banco descartável, nunca o seu `keytography.db`), em um terminal POSIX, na raiz do repositório; `--no-launch-profile` evita que o perfil de execução force `Development`:

```bash
export ASPNETCORE_ENVIRONMENT=Production ASPNETCORE_URLS=http://localhost:5247
export ConnectionStrings__Keytography="Data Source=$PWD/src/Keytography.Api/keytography-manual.db"
export Jwt__Key="$(openssl rand -base64 48)" Recovery__PrivateKeyPem="$(openssl genrsa 3072 2>/dev/null)"
export Cors__AllowedOrigins__0=https://app.exemplo.test AllowedHosts=localhost Proxy__Direct=true
dotnet run --project src/Keytography.Api --no-launch-profile
```

No Git Bash do Windows use `$(pwd -W)` no lugar de `$PWD` (o `dotnet` não entende o caminho `/e/...`). Tire uma variável de cada vez e a API deve falhar ao subir nomeando a chave. Apague `keytography-manual.db` ao terminar. Os testes automáticos (`dotnet test`) cobrem cada caso (`ProductionHardeningTests`).

## Envio de e-mail (`Email:*`)

Desde o `keytography-024` ([ADR-0010](../decisions/ADR-0010-background-email-delivery.md)) o e-mail de verificação e o de redefinição saem por SMTP, **em segundo plano**: a API responde sem esperar o provedor, e uma fila em memória entrega com até 4 tentativas (esperas de 10 s, 60 s e 5 min). O comportamento está na [capability de autenticação](../capabilities/authentication-and-users/README.md).

| Chave | Valor |
| --- | --- |
| `Email:Provider` | `Log` (padrão em desenvolvimento: o e-mail, **com o token**, só vai para o log) ou `Smtp`. Qualquer outro valor faz a API falhar ao subir, em qualquer ambiente. **`Production` exige `Smtp`** |
| `Email:Smtp:Host` | servidor SMTP (obrigatório com `Smtp`) |
| `Email:Smtp:Port` | de 1 a 65535 (padrão 587, a porta de `StartTls`; 465 é a de `SslOnConnect`) |
| `Email:Smtp:Security` | `StartTls` ou `SslOnConnect` (a comparação é exata). `None` só é aceito **fora de `Production`, com `Host` de loopback e sem `Username` nem `Password`**, para um SMTP local de captura. `Auto` e `StartTlsWhenAvailable` nunca são aceitos. A validação do certificado do servidor é a do MailKit, sem desvio |
| `Email:Smtp:Username` e `Email:Smtp:Password` | as duas, ou nenhuma (fora de `Production`); obrigatórias em `Production`. A senha só vem de segredo ou variável de ambiente (`Email__Smtp__Password`), nunca do `appsettings.json` versionado |
| `Email:From:Address` | endereço do remetente (mesmo validador do cadastro) |
| `Email:From:Name` | opcional, até 100 caracteres, sem caractere de controle |

As mensagens de erro de configuração nomeiam a chave e o motivo, nunca o valor. Em variável de ambiente: `Email__Provider=Smtp`, `Email__Smtp__Host=...` (`__` no lugar de `:`).

**Links nos e-mails (`Web:BaseUrl`, `keytography-025`, [ADR-0011](../decisions/ADR-0011-email-links-token-in-fragment.md)):** o e-mail traz um link `{Web:BaseUrl}/verify-email#token=…` (ou `/reset-password#token=…`), com o token no **fragmento**, e o token de novo em texto logo abaixo. `Web:BaseUrl` é a origem da interface (`Web__BaseUrl=https://app.exemplo.com` em variável de ambiente): fora de `Production`, ausente vale `http://localhost:5173` e `http` só é aceito em loopback; em `Production` é obrigatória, em `https` e igual a um item de `Cors:AllowedOrigins`. Presente e inválida faz a API falhar ao subir em qualquer ambiente (a mensagem nomeia a chave, nunca o valor). O domínio do link vem só dela, nunca do cabeçalho da requisição. **Desative o rastreamento de cliques do provedor de e-mail:** um provedor que reescreve os links passa o endereço de destino, com o token no fragmento, pelo servidor dele.

**Capturar os e-mails localmente** (banco descartável, nenhum e-mail sai da sua máquina). Com um SMTP de captura em loopback, por exemplo o [Mailpit](https://mailpit.axllent.org/) (`mailpit`, SMTP na porta 1025 e interface em `http://localhost:8025`), em um terminal POSIX, na raiz do repositório:

```bash
export ConnectionStrings__Keytography="Data Source=keytography-manual.db"
export Email__Provider=Smtp Email__Smtp__Host=localhost Email__Smtp__Port=1025 Email__Smtp__Security=None
export Email__From__Address=no-reply@keytography.test Email__From__Name=Keytography
dotnet run --project src/Keytography.Api
```

Cadastre um usuário e peça **Esqueci minha senha** e `POST /auth/resend-verification`: os três e-mails aparecem na interface do Mailpit, e o log da API **não** traz token, endereço nem corpo. Se o SMTP local estiver parado, a requisição responde normalmente e o log mostra só o tipo da falha e o identificador da mensagem. Apague `keytography-manual.db` ao terminar.

**Provedor real:** defina `Email__Smtp__Password` (e os demais `Email__*`) **no seu próprio terminal**, nunca em arquivo versionado nem em mensagem de commit ou de PR; use `Security=StartTls` (587) ou `SslOnConnect` (465). SPF, DKIM e DMARC do domínio do remetente são do DNS de quem implanta (o guia de implantação os detalha no plano `keytography-026`); sem eles a caixa de entrada pode classificar a mensagem como spam. Os testes automáticos (`EmailDeliveryServiceTests`, `SmtpEmailSenderTests`, `EmailDeliveryApiTests`, `EmailConfigurationTests` e `ProductionHardeningTests`) cobrem a fila, a política de falha, o remetente, o reenvio, o teto por conta e a validação da configuração.

## Limite de tentativas (`RateLimiting:*`)

Desde o `keytography-023` os endpoints de autenticação limitam tentativas, em qualquer ambiente (`429` com `Retry-After`; o comportamento está na [capability de autenticação](../capabilities/authentication-and-users/README.md)). Cada política tem `PermitLimit` (de 1 a 1000) e `WindowSeconds` (de 1 a 86400); fora disso a API não sobe, e **não há chave para desligar**. O limite é em memória: reiniciar a API zera os contadores.

| Política (`RateLimiting:<Política>:…`) | Endpoint | Chave do limite | Padrão |
| --- | --- | --- | --- |
| `Login` | `POST /auth/login` | endereço | 10 em 15 min |
| `LoginIdentifier` | `POST /auth/login` | endereço + login | 5 em 15 min |
| `Register` | `POST /auth/register` | endereço | 5 em 1 h |
| `ForgotPassword` | `POST /auth/forgot-password` | endereço | 5 em 1 h |
| `ForgotPasswordIdentifier` | `POST /auth/forgot-password` | endereço + e-mail | 3 em 1 h |
| `ResendVerification` | `POST /auth/resend-verification` | endereço | 5 em 1 h |
| `ResendVerificationIdentifier` | `POST /auth/resend-verification` | endereço + e-mail | 3 em 1 h |
| `VerifyEmail` | `POST /auth/verify-email` | endereço | 10 em 15 min |
| `ResetPassword` | `POST /auth/reset-password` | endereço | 10 em 15 min |
| `ChangePassword` | `POST /auth/change-password` | usuário | 5 em 15 min |

Em variável de ambiente: `RateLimiting__Login__PermitLimit=3` e `RateLimiting__Login__WindowSeconds=60`. O endereço é o que a configuração de proxy entrega (em desenvolvimento, o da sua máquina).

Para ver o `429` sem esperar, suba a API (banco de desenvolvimento ou descartável) com um teto baixo e repita o mesmo pedido; no Git Bash:

```bash
export RateLimiting__Login__PermitLimit=3 RateLimiting__Login__WindowSeconds=60
dotnet run --project src/Keytography.Api
# em outro terminal: 3 respostas 401 e então 429
for i in 1 2 3 4; do curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:5247/auth/login -H "Content-Type: application/json" -d '{"login":"ana","password":"errada"}'; done
curl -si -X POST http://localhost:5247/auth/login -H "Content-Type: application/json" -d '{"login":"ana","password":"errada"}' | head -12
```

O último comando mostra `429`, `Retry-After: 60` e o corpo `application/problem+json` genérico. Um corpo acima de 16 KB nesses endpoints responde `413`. Os testes automáticos (`AuthRateLimitingTests`, `dotnet test`) cobrem cada endpoint, a chave do endereço, a concorrência e a configuração.

## Ferramentas locais (dotnet-ef)

O projeto usa um [manifesto de ferramentas locais](../../.config/dotnet-tools.json) para o `dotnet-ef` (usado para gerar novas migrations). Restaure com:

```
dotnet tool restore
```

Para gerar uma nova migration depois de alterar o modelo em `Keytography.Infrastructure`:

```
dotnet ef migrations add <Nome> --project src/Keytography.Infrastructure --startup-project src/Keytography.Api --output-dir Migrations
```

## Interface web (`web/`)

A interface web (`keytography-007` em diante) é um projeto separado em `web/` (React + TypeScript + Vite), com toolchain Node/npm.

**Pré-requisitos:** Node.js 22.12 ou superior (o CI usa Node 24) e a API rodando localmente (seção [Steps](#steps)).

1. Instalar dependências (a partir de `web/`):
   ```
   npm install
   ```
2. Subir o servidor de desenvolvimento (porta fixa **5173**):
   ```
   npm run dev
   ```
3. Abrir `http://localhost:5173`. Sem sessão, a interface mostra o login (ver [Primeiro acesso](#primeiro-acesso-na-interface-web)); depois de entrar, a tela inicial mostra o estado do sistema (`GET /health`).

**Como a interface encontra a API:** por padrão em `http://localhost:5247` (o `dotnet run`). Para outra URL, copie `web/.env.example` para `web/.env.local` e ajuste `VITE_API_BASE_URL`. A API só aceita requisições do navegador vindas de origens liberadas via CORS — por padrão `http://localhost:5173` e `http://127.0.0.1:5173`; para outras origens, configure `Cors:AllowedOrigins` (lista) na API (ex.: via user-secrets).

### Primeiro acesso na interface web

1. Abra `http://localhost:5173`: sem sessão, a interface leva ao login. Clique em **Criar conta** e preencha o formulário (o primeiro usuário cadastrado vira `Admin`).
2. Em desenvolvimento a API não envia e-mail de verdade (`Email:Provider=Log`, o padrão): o token de verificação aparece no **log do `dotnet run`**, numa entrada `E-mail (dev, nao enviado de verdade) para ... | Corpo: Para confirmar seu e-mail, abra o link a seguir (vale por 24 horas): http://localhost:5173/verify-email#token=<TOKEN> ...`, com o link e, de novo, o token (64 caracteres hexadecimais) em uma linha própria. Para receber o e-mail de verdade num SMTP local de captura, veja [Envio de e-mail](#envio-de-e-mail-email). Se o e-mail não chegar, use **Reenviar** (`POST /auth/resend-verification`, ver a capability de autenticação).
3. **Copie o link do log para a barra de endereço** (abre **Verificar e-mail** com o token já preenchido e o fragmento some do endereço) e clique em **Verificar**; ou, na tela **Verificar e-mail** (aberta após o cadastro), cole só o token. Nada é confirmado até o clique. Se o e-mail não chegou, use **Reenviar e-mail** na mesma tela (espera de 60 s entre pedidos). Em seguida, entre com o login e a senha.
4. Para redefinir a senha, use **Esqueci minha senha**; o e-mail de redefinição também aparece no log da API (vale 1 hora), com um link `…/reset-password#token=…` que preenche a tela **Redefinir senha** (ou cole só o token).

A interface guarda só o access token (15 minutos), **em memória**; a sessão vive na API e o refresh token em um cookie `HttpOnly`. Recarregar a página (F5) ou abrir outra aba restaura a sessão sozinho, o token é renovado em segundo plano e "Sair" encerra a sessão no servidor. Por causa do cookie, a origem da interface precisa estar em `Cors:AllowedOrigins` (padrão: `http://localhost:5173`). Para ver a renovação sem esperar, suba a API com `Sessions__AccessTokenMinutes=1` (a interface renova ~30 s antes do vencimento).

### Verificando a sessão na interface web

Roteiro repetível (o usado na verificação manual do `keytography-017`), com um banco descartável e o access token curto para ver a renovação rápido:

1. Suba a API como em [Verificando as sessões com curl](#verificando-as-sessões-com-curl) (`Sessions__AccessTokenMinutes=1`, banco descartável) e a interface (`npm run dev`); crie e verifique um usuário de teste (acima).
2. Entre pela interface. No painel de desenvolvedor do navegador, **Application → Local/Session storage** deve estar vazio, e `document.cookie` não mostra o cookie de refresh (`HttpOnly`).
3. Recarregue a página (F5): continua logado, e a aba **Network** mostra `POST /auth/refresh` no carregamento, seguido de `GET /auth/me`.
4. Espere cerca de 30 s com a aba aberta: aparecem `POST /auth/refresh` e `GET /auth/me` sem a tela mudar, repetidos a cada ~30 s.
5. Clique em **Sair**: `POST /auth/logout` responde 204 e a interface vai ao login; F5 depois disso recebe 401 em `/auth/refresh` e fica no login, sem aviso de expiração.
6. Complemento (não é o logout da interface do passo 5, que usa o seu próprio cookie): o access token **antigo** deixa de valer depois do logout. A interface não expõe o token, então prove o comportamento do servidor com uma sessão de curl:

   ```bash
   B=http://localhost:5247; H='content-type: application/json'
   TOKEN=$(curl -s -c /tmp/kt-jar.txt -X POST $B/auth/login -H "$H" -d '{"login":"manual","password":"Senha-Manual-1"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')
   code() { curl -s -o /dev/null -w "%{http_code}\n" "$@"; }
   code $B/auth/me -H "Authorization: Bearer $TOKEN"                    # esperado: 200
   code -b /tmp/kt-jar.txt -X POST $B/auth/logout                       # esperado: 204
   code $B/auth/me -H "Authorization: Bearer $TOKEN"                    # esperado: 401
   ```

7. Troca de conta: entre como o usuário A na aba 1, e como outro usuário B na aba 2 do mesmo navegador; ao renovar (ou numa nova chamada), a aba 1 avisa e passa a mostrar B.

### Verificando o cofre na interface web

Roteiro repetível (o usado na verificação manual do `keytography-009`), com a API local e um usuário de teste já verificado (ver os roteiros acima):

1. Entre pela interface e abra **Cofre** na navegação: a lista vem vazia, com o estado vazio e o botão **Nova entrada**.
2. Crie uma entrada com título, login, senha e um campo adicional (ex.: `URL`): você é levado ao detalhe, com a senha **oculta**; ela aparece em **Mostrar senha** e volta a ficar oculta sozinha depois de 30 s ou ao trocar de aba do navegador.
3. **Copiar senha**: cole em outro lugar; depois de ~20 s, com a janela em foco, o clipboard fica vazio (se você estiver em outra janela, ele limpa quando você volta ao navegador). Copie e clique em **Sair**: o clipboard é limpo na hora.
4. **Editar**: o formulário abre com os dados atuais (inclusive o campo adicional); troque a senha, salve e abra **Ver histórico de senhas**: a senha anterior aparece oculta, com a data da troca.
5. **Mover para a lixeira** (o diálogo pede confirmação; **Cancelar** não move nada), abra **Lixeira**, **Restaurar** (a entrada volta à lista) e mova de novo; **Excluir definitivamente** pede digitar `EXCLUIR` e a entrada some de vez.
6. No painel do navegador, confira que **Application → Local/Session storage** não tem a senha e que a URL é só `/vault/<id>`.
7. Reinício da API: com a API rodando, abra o detalhe de uma entrada, pare e suba a API de novo e clique em **Editar**: o servidor responde 401 ao buscar o detalhe por falta da DEK em cache (a edição tem consulta própria, então o erro aparece já ao abrir) e a interface leva ao login com o aviso de sessão expirada, sem mostrar a senha.
8. Força da senha (`keytography-010`): crie uma entrada com uma senha curta e inédita, como `abc` (que ainda não foi usada em nenhuma entrada nem no histórico), e abra o detalhe: o medidor mostra **Fraca · 59 de 100** (a média da API dá 59, mas tamanho e variedade de caracteres reprovam: **Critérios atendidos: 2 de 4**, e a faixa é rebaixada pelos critérios), com **Não atende** nessas duas linhas (se a senha já foi usada, o reuso também reprova e a nota cai para 34); edite para uma senha longa e variada (ex.: 24 caracteres com letras, números e símbolos) e salve: o detalhe passa a **Forte · 100 de 100** com os quatro critérios atendidos (nunca a nota anterior); crie outra entrada com **a mesma** senha longa: a faixa vira **Média · 75 de 100** e "Senha não reutilizada" mostra **Não atende** (uma senha forte repetida não é "forte"). Os formulários de criar e editar não mostram a força. No inspetor de acessibilidade, o medidor tem o papel "meter" com o valor e a faixa.
9. Geração de senha (`keytography-011`): em **Nova entrada**, clique em **Gerar senha** (abre um diálogo) e em **Gerar**: a senha aparece **oculta**, com a força e o aviso de que a nota não considera o reuso; **Mostrar senha gerada** a revela e **Gerar novamente** troca o valor, de novo oculto. **Cancelar**, Esc ou clique fora não mudam o campo de senha; **Usar esta senha** preenche o campo (oculto) sem salvar a entrada. Para o caso inatingível, use tamanho `4` e nota mínima `100`: a mensagem pede um tamanho maior ou uma nota menor, e os parâmetros continuam. Tamanho `200` é recusado no próprio campo. Apertar Enter num parâmetro gera, e nunca salva a entrada. Repita em **Editar**: depois de usar e salvar, a senha anterior aparece no histórico.
10. Troca de conta entre abas: na aba 1 entre como A e abra uma entrada; na aba 2 entre como B; ao renovar a sessão (ou numa nova chamada), a aba 1 avisa e volta ao início, e a senha de A não permanece na tela.

### Verificando as configurações de conta

Roteiro repetível (o usado na verificação manual do `keytography-012`), com um banco descartável e um usuário de teste verificado. Entre também por um **segundo navegador** (ou janela anônima), para ter duas sessões (na entrega, a segunda sessão foi um cliente `curl`):

1. Abra **Configurações**: o perfil mostra login, e-mail e perfil de acesso, sem edição.
2. Em **Alterar senha**, informe uma senha atual errada: a mensagem aparece no campo e você continua logado.
3. Antes de trocar, peça um link em **Esqueci minha senha** (no segundo navegador, deslogado) e guarde o token. Troque a senha com a atual correta: os campos são limpos e você continua logado; o outro navegador cai na chamada seguinte; a senha antiga não faz login e a nova faz; o token guardado é recusado.
4. Pare e suba a API de novo, sem recarregar a página, e troque a senha outra vez: a troca funciona (o cofre continua exigindo novo login).
5. Com a API parada, **Sair de todos os dispositivos** e confirme: você vai ao login com o aviso de que as outras sessões podem continuar abertas.
6. Suba a API, entre nos dois navegadores e repita o passo 5: o aviso é de que todas foram encerradas, e o outro navegador cai na chamada seguinte.

### Verificando o limite de tentativas na interface web

Roteiro do `keytography-023`, com banco descartável e um usuário de teste verificado. Suba a API com tetos baixos (`RateLimiting__Login__PermitLimit=3`, `RateLimiting__ForgotPassword__PermitLimit=2`, `RateLimiting__ChangePassword__PermitLimit=2`, todos com `WindowSeconds=120`):

1. Em **Entrar**, erre a senha três vezes e tente de novo: a quarta tentativa mostra "Muitas tentativas. Tente novamente em 2 minutos." (não "Login ou senha incorretos."), a sessão não é aberta nem marcada como expirada e o formulário continua preenchido.
2. Em **Esqueci minha senha**, envie o mesmo e-mail duas vezes e uma terceira: a mensagem de "muitas tentativas" aparece, sem revelar se o e-mail existe.
3. Entre (depois da espera, ou reiniciando a API) e, em **Configurações**, erre a senha atual duas vezes e tente uma terceira, já com a senha certa: a mensagem diz "Muitas tentativas. Nada foi alterado…", você continua logado, os campos continuam preenchidos e a senha não mudou.
4. Reinicie a API e confira que a tela volta a funcionar.

### Verificando a supervisão do Admin

Roteiro repetível (o usado na verificação manual do `keytography-013`), com um banco descartável e duas contas verificadas: a primeira cadastrada é `Admin`, a segunda é `Member` e tem uma entrada no cofre:

1. Como `Member`, abra **Configurações**: o perfil mostra o **ID da conta** com botão de copiar. Não há **Supervisão** na navegação, e abrir `/supervision` volta ao início.
2. Como `Admin`, abra **Supervisão**, informe o ID do `Member` e abra o cofre: a lista traz título, login e data; o detalhe traz a senha **oculta**, com revelar e copiar, e nenhum botão de editar ou excluir. **Application → Local/Session storage** continua vazio.
3. Informe um ID bem formado e inexistente (ex.: `00000000-0000-4000-8000-000000000000`): **Usuário não encontrado**.
4. **Recalcular** abre uma confirmação (nada é enviado antes dela) e, confirmado, mostra quantas entradas foram reavaliadas.
5. Pare a API e recalcule de novo: a tela diz que não dá para saber se aconteceu e não reenvia.

### Verificando as preferências de aparência

Roteiro repetível (o usado na verificação manual do `keytography-018`), com um banco descartável, uma conta verificada e algumas entradas, uma delas com título e login longos sem espaços:

1. Em **Configurações**, mude tema e cor de destaque: a aplicação muda na hora e continua assim depois do F5.
2. Escolha uma **cor do avatar** diferente do destaque e volte a **Acompanhar a cor de destaque**: o avatar muda na tela e no menu. Recolha a barra lateral (o avatar fica acima do botão de sair) e abra a gaveta em tela estreita.
3. Para cada formato da lista (**Lista**, **Tabela**, **Cards**, **Blocos**), abra o **Cofre** em 375, 768 e 1280 px: sem rolagem horizontal da página, e cada entrada leva ao detalhe. A lixeira não muda.
4. Com duas abas, mude o tema e o formato em uma: a outra acompanha sem recarregar.
5. **Application → Local storage** tem só `keytography.appearance`.

### Verificando a busca rápida e os atalhos

Roteiro repetível (o usado na verificação manual do `keytography-019`), com um banco descartável, uma conta verificada e algumas entradas, uma delas com acento no título e outra com título e login longos sem espaços:

1. Na tela inicial, abra a busca com **Ctrl+K** (Cmd+K no macOS), com **`/`** e com o botão **Buscar**: o foco vai para o campo, sem a tecla do atalho digitada; `Esc` fecha e devolve o foco.
2. Digite o título sem o acento e em maiúsculas: a entrada aparece. Use as setas e Enter: o detalhe abre e a busca fecha.
3. Em 375 e 1280 px, busque a entrada longa: sem rolagem horizontal. No celular, o botão fica na barra superior; com a barra lateral recolhida, é o ícone de lupa.
4. Aperte **`n`** fora de um campo: abre **Nova entrada**. Ali, digite `n/` no título (é texto), saia do campo e aperte `/` e `n`: nada acontece; Ctrl+K abre a busca.
5. Em **Configurações**, desligue **Atalhos de uma tecla** com outra aba aberta na mesma tela: a outra acompanha; `/` e `n` não fazem nada e Ctrl+K continua.
6. **Application → Local storage** tem só `keytography.appearance`, sem o texto buscado.

### Verificando o polimento da interface

Roteiro repetível (o usado na verificação manual do `keytography-014`), com um banco descartável, uma conta `Admin` (a primeira cadastrada) e uma `Member`; crie pela API entradas com título, login e campo adicional (nome e valor) longos sem espaços, uma delas na lixeira, e uma do `Member` para supervisionar:

1. **Endereço inexistente:** com e sem sessão, `/nao-existe` mostra "Página não encontrada" com o botão "Ir para o início"; sem sessão, ele não leva ao login.
2. **Títulos de aba:** cada tela mostra o seu ("Cofre · Keytography", "Entrada · Keytography"…), nunca o título da entrada nem um identificador.
3. **Três tamanhos:** em 375, 768 e 1280 px (e nas quatro exibições da lista), nenhuma tela tem rolagem horizontal: detalhe, edição, lixeira, supervisão (lista e detalhe), configurações e as de autenticação. Ao rolar uma lista longa, a barra lateral (768 e 1280) ou a superior (375) fica à vista.
4. **Só pelo teclado:** crie uma entrada (Tab até o título, digite, Enter), mova-a para a lixeira (o `Esc` no diálogo devolve o foco ao botão) e restaure-a (o foco vai para o vizinho ou para o título da lixeira); Tab em **Configurações** alcança todos os controles, sempre com o anel de foco visível.
5. **Erro de envio:** no login, uma senha errada leva o foco ao aviso, e enviar de novo a mesma senha errada o leva de volta a ele.
6. **Salvar:** criar uma entrada mostra "Entrada salva." no detalhe; uma falha não mostra.
7. **Temas × cores:** em uma amostra dos 4 temas (incluindo os de alto contraste) e das 9 cores, o texto sobre o destaque é legível, a borda dos campos aparece e a barra de força é visível.

### Verificando o acabamento de acessibilidade

Roteiro repetível (o usado na verificação manual do `keytography-021`), com um banco descartável (API em `ASPNETCORE_ENVIRONMENT=Development`, senão o segredo do JWT não é lido) e uma conta verificada com algumas entradas:

1. **Link de pular:** recarregue uma tela da área autenticada e aperte Tab uma vez: aparece "Pular para o conteúdo" no canto, com o anel de foco. Enter leva o foco ao conteúdo (a URL não ganha `#`), e o Tab seguinte vai ao primeiro controle da tela, não à barra lateral.
2. **Foco entre telas:** em **Cofre**, Tab até uma entrada e Enter; pelo menu lateral; pela busca rápida (Ctrl+K, digitar, Enter); com a tecla `n`: em todos, o foco fica no conteúdo da tela nova e o Tab seguinte vai ao primeiro controle dela. Voltar e avançar do navegador e F5 não movem o foco. Esc na busca devolve o foco a quem o tinha.
3. **Gaveta (375 px):** abra o menu pelo teclado e escolha um item: a gaveta fecha com o foco no conteúdo, não no botão do menu. Escolher o item da tela em que você já está devolve o foco ao botão do menu.
4. **Tela de erro de renderização:** faça uma tela lançar um erro com uma alteração local descartável (por exemplo, um `throw` no início de `HealthPage`; **nunca commite**, desfaça com `git checkout`) e abra `/`: o texto é genérico, sem mensagem técnica, e o foco está no conteúdo da tela de erro.
5. **Movimento reduzido:** o painel de navegador do app não emula `prefers-reduced-motion`. No Chrome (DevTools, **Rendering**, "Emulate CSS media feature prefers-reduced-motion") abra a busca e a gaveta e confira que não animam; sem isso, aplique o corpo da regra de `index.css`, sem o `@media`, e confira as durações computadas.
6. **Só pelo teclado:** cadastro (Tab entre os campos e Enter), entrada, criar uma entrada, copiar a senha (Enter no botão) e trocar uma preferência em **Configurações** com as setas, sempre com o anel de foco visível em cada parada. A escrita no clipboard exige um navegador que a permita (o painel do app a nega).

**Scripts úteis (em `web/`):**

| Comando | O que faz |
| --- | --- |
| `npm run build` | Checagem de tipos + build de produção |
| `npm run lint` | Lint (`oxlint`) |
| `npm run format` / `npm run format:check` | Formata / verifica a formatação (Prettier) |
| `npm test` | Testes (Vitest + React Testing Library) |
| `npm run api:types` | Regenera os tipos do cliente a partir de `docs/reference/openapi.json` |

O contrato da API (`docs/reference/openapi.json`) é gerado pela própria API; ver [docs/reference/README.md](../reference/README.md) para regenerá-lo depois de mudar um endpoint. Convenções de código da interface: [web-frontend-conventions.md](./web-frontend-conventions.md).

## Verificações de governança

`dotnet test` também confere a documentação do repositório (planos, `STATUS.md`/`ROADMAP.md`, links internos, README raiz nos planos) e a convenção de nomes de branches e PRs. Para rodar só essas verificações:

```bash
dotnet test --filter "FullyQualifiedName~DocumentationGovernance"
dotnet test --filter "FullyQualifiedName~BranchNaming"
```

Cada falha indica o arquivo, a regra e como corrigir. Detalhes e o procedimento de exceção: [DOCUMENTATION-GUIDE.md](../DOCUMENTATION-GUIDE.md#verificação-automática-de-governança).

