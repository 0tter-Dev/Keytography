# ADR-0011: Links nos e-mails com o token no fragmento e confirmação só por ação da pessoa

## Context

Depois do `keytography-024` o token de verificação e o de redefinição chegam por e-mail, mas a pessoa ainda precisava copiá-lo e colá-lo na tela certa. Um link no e-mail resolve isso, mas um token em um endereço pode vazar por vários caminhos: o log de acesso do servidor e do proxy (caminho e consulta), o cabeçalho `Referer` de qualquer pedido que a página faça depois, o histórico do navegador e, se a tela confirmasse sozinha, um leitor de link de e-mail (antivírus, pré-visualização) que abrisse o endereço e consumisse o token antes da pessoa.

O token em si não muda: 32 bytes em hexadecimal maiúsculo, validade de 24 h (verificação) e 1 h (redefinição), uso único, guardado em texto puro no banco (limitação anterior, ver a [capability de autenticação](../capabilities/authentication-and-users/README.md)).

Decidido no planejamento da etapa Produção (2026-12-30) e confirmado pelo usuário em 2027-01-01 (plano `keytography-025`, PR de ativação `0tter-Dev/Keytography#75`). A implantação, com os registros DNS e o aviso sobre o provedor, é do plano `keytography-026`.

## Decision

1. **O token vai só no fragmento do endereço.** O e-mail de verificação traz `{Web:BaseUrl}/verify-email#token=<token>` e o de redefinição `{Web:BaseUrl}/reset-password#token=<token>`. O navegador não envia o fragmento ao servidor, não o põe em `Referer` e ele não aparece em log de acesso. Nunca em caminho nem em consulta. O token também segue em texto no corpo do e-mail, logo abaixo, para quando o link não abrir.
2. **`Web:BaseUrl` é a única fonte do domínio do link.** Nunca `Host`, `Origin`, `X-Forwarded-Host` nem qualquer dado da requisição. Regras, validadas ao subir (a mensagem nomeia a chave, nunca o valor, como nos [ADR-0009](./ADR-0009-production-topology-and-configuration.md) e [ADR-0010](./ADR-0010-background-email-delivery.md)):
   - presente e inválida falha em **qualquer** ambiente: precisa ser uma origem absoluta, só com esquema, host e porta opcional, sem caminho, consulta, fragmento, usuário nem espaço; `http` só com host de loopback e fora de `Production`;
   - **`Production` exige a chave**, em `https`, igual (depois de normalizada: esquema e host em minúsculas, sem barra final nem porta padrão) a um item de `Cors:AllowedOrigins`;
   - fora de `Production`, ausente vale `http://localhost:5173` (o padrão do CORS).
3. **A interface lê o fragmento, preenche o campo e o remove, sem confirmar.**
   - Só vale um fragmento que seja exatamente `#token=` mais 64 caracteres hexadecimais maiúsculos (`^[0-9A-F]{64}$`, o formato que a API emite); qualquer outro valor é ignorado, sem erro.
   - O fragmento é removido do endereço **pelo roteador** (`navigate` com `replace`), nunca por um `history.replaceState` direto, que apagaria o `idx` e a `key` que o roteador guarda em `history.state`. Assim o token sai do endereço e do histórico.
   - **Nada é confirmado sozinho:** a pessoa clica em **Verificar** ou **Redefinir senha**. Abrir ou pré-visualizar o link não verifica e-mail nem redefine senha.
   - O token lido só existe como valor do campo: nunca em armazenamento do navegador, título da aba, `console.*` nem em requisição antes da confirmação.
4. **Reenvio da verificação na interface, só em `/verify-email`.** O atalho do login para e-mail não verificado continua sendo um link para essa tela, sem levar o login digitado. A mensagem de sucesso é sempre a mesma (texto do arquivo de tradução), o botão fica desabilitado durante o pedido e por 60 s depois de qualquer resposta do servidor (`200` ou `429`), e o `429` mostra a mensagem do limite de tentativas. A espera é só conforto da interface; o limite de verdade é o do servidor (`023`, `024`).
5. **Nenhum endpoint muda:** o contrato da API (`openapi.json`, `schema.d.ts`) fica como está.

## Consequences

- Um provedor SMTP que reescreve os links (rastreamento de cliques) passa o endereço de destino, com o token no fragmento, pelo servidor dele. É preciso **desativar o rastreamento de cliques no provedor**; o código não tem como detectar, e o guia de execução local e o de implantação (`026`) dizem isso.
- O token fica visível no campo até a confirmação (na tela e para quem olhar): é o preço de não confirmar automaticamente.
- Quem abre o link em outro dispositivo ainda precisa entrar de novo depois de confirmar.
- A espera de 60 s do reenvio reinicia ao recarregar a página.
- Em `Production` a API não sobe sem `Web:BaseUrl` válida; em desenvolvimento nada novo é exigido.
- O formato do token fica acoplado nos dois lados (a API emite `[0-9A-F]{64}` e a interface só aceita isso do fragmento); mudar um exige mudar o outro, e um teste de backend prende o formato emitido.
