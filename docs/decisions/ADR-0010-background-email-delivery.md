# ADR-0010: Entrega de e-mail em segundo plano e política de falha

## Context

Até o `keytography-023` o único remetente era o `LoggingEmailSender`, que grava o **token inteiro** no log em nível `Information`, e o envio era aguardado **dentro** da requisição. Com um provedor SMTP real isso teria dois efeitos: o token vazaria em qualquer log de produção, e `forgot-password` demoraria mais quando o e-mail existe, o que anularia a resposta indistinguível que a [capability de autenticação](../capabilities/authentication-and-users/README.md) promete (a existência da conta viraria um canal de tempo).

Não havia reenvio da verificação, o cadastro aceitava qualquer texto com `@` como endereço (inclusive com quebra de linha) e nada limitava quantos e-mails uma conta podia receber.

Decisões confirmadas pelo usuário em 2026-12-30, no planejamento da etapa Produção, e revisadas com ele em 2027-01-01 (plano `keytography-024`, com o Design Gate aprovado antes da ativação). A implantação em si é do plano `keytography-026`; os links nos e-mails e a tela de reenvio, do `025`.

## Decision

1. **Os endpoints não enviam; eles enfileiram.** Eles chamam `IEmailOutbox.Enqueue(EmailMessage)`, que **nunca espera e nunca lança** (devolve se aceitou). `IEmailSender` passa a ser só o transporte usado por quem consome a fila. `EmailMessage` traz um `Guid` interno, gerado ao enfileirar, que é a única identificação da mensagem em log.
2. **Fila em memória, limitada, com um único consumidor.** 200 mensagens; cheia, a mensagem nova é **descartada com registro**. Um `BackgroundService` consome uma mensagem por vez.
3. **Política de falha** (constantes no código, em `EmailDeliveryOptions`):
   - até **4 tentativas** por mensagem, com espera de **10 s, 60 s e 5 min** entre elas, e **30 s** de limite por tentativa;
   - falha **permanente** não repete: resposta `5xx` do servidor (inclusive autenticação e destinatário recusados) e configuração ou endereço inválidos; rede, tempo esgotado e `4xx` repetem;
   - depois da última tentativa ou de uma falha permanente a mensagem é descartada com registro;
   - ao desligar, o serviço tenta esvaziar a fila por até **10 s** e então termina; uma mensagem em espera de nova tentativa não é repetida depois do pedido de parada;
   - uma exceção no consumidor é capturada; o serviço continua consumindo.
4. **Nada sensível em log.** Uma falha registra só o **tipo** da exceção, o identificador interno da mensagem e o número da tentativa. Nunca `Message`, `ToString()` nem `StackTrace` de exceção (no MailKit a mensagem traz a resposta do servidor, que costuma incluir o endereço), nunca endereço, token, corpo nem senha SMTP, e **nunca um `ProtocolLogger`** (ele registra credenciais e o corpo). `SmtpConnectionSettings` não imprime a senha. O `EmailSendException` que sai do remetente tem texto fixo e nenhuma exceção interna.
5. **SMTP com MailKit 5.2.1** (dependência estratégica nova, aprovada no planejamento), em `Infrastructure`, sobre uma costura própria (`ISmtpTransport`) para testar sem rede. Uma conexão nova por mensagem, com `Timeout` explícito e a **validação de certificado do MailKit sem nenhum desvio** (nem callback, nem revogação desligada). A versão fica fixada no `csproj`; uma atualização passa por `dotnet list package --vulnerable --include-transitive` e por esta decisão.
6. **Configuração em `Email:*`, validada por regra** (mesmo padrão do [ADR-0009](./ADR-0009-production-topology-and-configuration.md): a mensagem nomeia a chave, nunca o valor):
   - `Email:Provider` é `Log` ou `Smtp`; qualquer outro valor falha ao subir **em todos os ambientes**; `Development` mantém `Log` como padrão;
   - **`Production` exige `Smtp`**, com `Host`, `Port` de 1 a 65535, `Security` em `StartTls` ou `SslOnConnect` (comparação exata; nunca `Auto`, `StartTlsWhenAvailable` nem `None`), `Username` e `Password`, `From:Address` válido e `From:Name` com até 100 caracteres e sem caractere de controle;
   - `Security=None` só é aceito **fora de `Production`, com `Host` de loopback e sem credenciais**, para um SMTP local de captura;
   - a senha SMTP vem de segredo ou variável de ambiente (`Email__Smtp__Password`); nada é guardado no banco.
7. **Endereço estrito, validado em dois lugares.** `EmailAddressValidator` (um único endereço, até 254 caracteres, um `@`, sem espaço, controle nem `<>,;:"()[]\`) vale no `register` (`400` no campo `email`) e de novo no remetente, que ainda exige que o `MailboxAddress.TryParse` devolva exatamente a string gravada. Um endereço que falhe no remetente é falha permanente e nunca vira mensagem. O destinatário é sempre o endereço **gravado** da conta, nunca o do corpo da requisição.
8. **Emissão de token única e teto por conta.** `UserToken` ganha `CreatedAt` (migração com preenchimento das linhas antigas a partir de `ExpiresAt`). Uma só rotina (`EmailTokenIssuer`) cria o token para `register`, `forgot-password` e o reenvio, dentro de uma transação que **toma o lock de escrita do SQLite antes de contar** (o `BeginTransactionAsync` do EF Core com SQLite já abre `BEGIN IMMEDIATE`, confirmado por sonda e fixado por teste concorrente): conta os tokens da conta e da finalidade da última hora; com **6 ou mais** nada é criado, invalidado nem enfileirado; senão cria o token, no reenvio invalida os de verificação anteriores ainda não usados, confirma e só então enfileira. O teto é contado nos `UserTokens`, por isso sobrevive ao reinício, e é deliberadamente maior que o limite de 3 por hora por endereço + e-mail do `023`.
9. **`POST /auth/resend-verification`** (anônimo) emite um novo token para conta existente e ainda não verificada; a resposta é **idêntica em todos os casos**, com mensagem própria. Tem duas políticas no limitador do `023` (`ResendVerification` e `ResendVerificationIdentifier`).

## Consequences

- A resposta de `register`, `forgot-password` e `resend-verification` não depende de o provedor estar lento, fora do ar ou recusando: uma falha de entrega não desfaz o cadastro nem o token, e o reenvio resolve.
- A fila é volátil: um reinício perde as mensagens pendentes, e o usuário pede o reenvio. Uma nova tentativa pode entregar duas vezes; o token é o mesmo e vale uma vez.
- Uma entrega que falha gasta a cota do teto (a contagem é de tokens, não de e-mails entregues).
- Um atacante com dois ou mais endereços de origem pode silenciar os e-mails de uma conta por até 1 hora; o teto nunca destrói o token válido que a pessoa já tem.
- Endereços gravados antes desta mudança que não passam no novo validador nunca recebem e-mail.
- Em `Production` a API não sobe sem SMTP configurado e seguro; em desenvolvimento nada novo é exigido.
- Os tokens continuam em texto puro no banco e `forgot-password` continua sem invalidar tokens de redefinição anteriores (limitações anteriores, ver a capability).

## Alternatives Considered

- **Continuar aguardando o envio dentro da requisição (com o remetente SMTP):** rejeitada — o tempo da resposta passaria a revelar se o e-mail tem conta, e um provedor lento seguraria a requisição.
- **Fila persistente em disco ou no banco:** rejeitada por ora — exige esquema, limpeza e mais modos de falha; o reenvio cobre a perda por reinício. Reavaliar se a perda se mostrar um problema real.
- **Tarefa solta (`Task.Run`) em vez de fila e consumidor:** rejeitada — sem limite de memória, sem ordem, sem desligamento ordenado e sem lugar para a política de falha.
- **Bloquear a requisição até a fila aceitar:** rejeitada — a fila cheia viraria uma espera para quem chama; descartar com registro mantém a resposta independente da entrega.
- **Contar o teto em memória (ou pelo limitador de taxa):** rejeitada — zera no reinício, e o limitador por endereço não protege a cota de uma conta específica.
- **Invalidar os tokens antes de conferir o teto:** rejeitada — acima do teto o envio é suprimido, e a conta ficaria sem nenhum token válido.
- **Aceitar `StartTlsWhenAvailable` ou `Auto`:** rejeitada — seguem sem criptografia se o servidor (ou um intermediário) não oferecer TLS, e a credencial e o token viajariam abertos.
- **Registrar o diálogo SMTP (`ProtocolLogger`) ou a mensagem da exceção para diagnóstico:** rejeitada — registram credenciais, corpo e o endereço do destinatário; o tipo da exceção e o identificador interno bastam para a investigação.
- **Outra biblioteca ou `System.Net.Mail.SmtpClient`:** rejeitada — a própria Microsoft desaconselha o `SmtpClient` do framework para desenvolvimento novo e recomenda o MailKit.

## Canonical Links

- [docs/capabilities/authentication-and-users/README.md](../capabilities/authentication-and-users/README.md)
- [docs/decisions/ADR-0009-production-topology-and-configuration.md](./ADR-0009-production-topology-and-configuration.md)
- [docs/decisions/ADR-0004-versioned-openapi-contract.md](./ADR-0004-versioned-openapi-contract.md)
- [docs/guides/running-locally.md](../guides/running-locally.md#envio-de-e-mail-email)
- [docs/plans/README.md](../plans/README.md) (o plano `keytography-024` implementou esta decisão)
