---
id: keytography-025
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: medium
sequence: 26
depends_on: [keytography-024]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "web/: npm test, lint, format:check e build"
  - "dotnet test (testes novos dos links do e-mail; governança documental)"
  - "verificação manual no navegador: abrir o link do e-mail de verificação e o de redefinição, e reenviar a verificação, com banco descartável"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Links nos e-mails e reenvio da verificação na interface web

## Objective

Poupar a pessoa de copiar e colar o token: o e-mail traz um link que abre a tela certa já com o token preenchido, e a tela de verificação oferece "Reenviar e-mail" para quem não recebeu.

## Context

Depois do `024` o token chega por e-mail, mas a pessoa ainda precisa copiá-lo para a tela `/verify-email` ou `/reset-password`, que hoje só aceitam colar o token (sem leitura de endereço). O `024` criou `POST /auth/resend-verification` e o teto por destinatário; a interface ainda não o usa. A tela de login já tem um atalho para a verificação quando recebe `403` (e-mail não verificado).

Decidido no planejamento (2026-12-30): o token vai no **fragmento** do endereço (`#token=...`), que o navegador não envia ao servidor, não vai em `Referer` e não aparece em log de acesso do proxy. O texto com o token continua no e-mail como alternativa manual. Não é Design Gate porque nenhuma regra de autenticação muda (o token, a validade e o uso único são os de hoje), mas as invariantes abaixo valem do mesmo jeito.

## Scope

- **API:** configuração `Web:BaseUrl` (obrigatória em `Production` com `Email:Provider=Smtp`: origem `https` absoluta, sem caminho, e igual a uma das `Cors:AllowedOrigins`; em `Development` aceita `http://localhost:5173`). Os e-mails passam a incluir o link `{BaseUrl}/verify-email#token=<token>` e `{BaseUrl}/reset-password#token=<token>`, mantendo o token em texto no corpo.
- **Interface, leitura do fragmento:** `/verify-email` e `/reset-password` leem `#token=`, aceitam só o formato esperado do token (hexadecimal, 64 caracteres), preenchem o campo e **removem o fragmento do endereço** (`history.replaceState`) logo em seguida. **Não confirmam sozinhas:** a pessoa clica em "Confirmar" (um leitor de link de e-mail que execute JavaScript não consome o token).
- **Interface, reenvio:** em `/verify-email` e no atalho do login para `403`, campo de e-mail e botão "Reenviar e-mail" que chama `POST /auth/resend-verification`; a mensagem de sucesso é sempre a mesma ("Se houver uma conta aguardando confirmação, enviamos um novo e-mail"), com espera de 60 s no botão (só conforto; o limite de verdade é o do servidor) e a mensagem de `429` do `023`.
- Textos em `pt-BR` no arquivo de tradução, testes RTL e de backend, e provas por mutação na `Verification Matrix`.

## Out Of Scope

- Confirmar a verificação ou redefinir a senha automaticamente ao abrir o link.
- Link mágico de login, links profundos para Mobile ou Desktop, e-mail em HTML.
- Mudar o formato, a validade ou o armazenamento dos tokens.
- Cabeçalhos de segurança da interface (`026`).

## Approval

## Acceptance Criteria

- O e-mail de verificação e o de redefinição trazem o link de `Web:BaseUrl` com o token no fragmento e o token em texto; o link nunca contém o token em caminho ou em query string.
- Abrir o link preenche o campo do token, o fragmento some do endereço e do histórico (voltar não o traz de volta), e nada é enviado até a pessoa confirmar.
- Fragmento ausente, malformado, com formato inesperado ou com parâmetros extras é ignorado: o campo fica vazio, sem erro.
- O token lido do fragmento não vai para `localStorage`, `sessionStorage`, título da aba, console nem requisição alguma antes da confirmação.
- "Reenviar e-mail" responde sempre com a mesma mensagem (conta existente ou não) e respeita a espera de 60 s e o `429`.
- Sem `Web:BaseUrl` válida em `Production` com SMTP, a API não sobe.
- O texto novo vem do arquivo de tradução; teclado e leitor de tela funcionam nos campos e botões novos como nas demais telas.
- `README.md` da raiz e capabilities refletem o estado real.
- O CI permanece verde.

## Validation

- `npm test`, `lint`, `format:check` e `build` em `web/`; `dotnet test`.
- Verificação manual no navegador com banco descartável e o remetente `Log` (o log traz o link): cadastro, abrir o link, confirmar, pedir redefinição, abrir o link, redefinir, e reenviar a verificação; o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Token fora de servidor, histórico e `Referer`:** só o fragmento carrega o token; depois de lido ele é removido do endereço.
2. **Nunca confirmar sem ação da pessoa:** abrir ou pré-visualizar o link não verifica e-mail nem redefine senha.
3. **Token só como texto:** nunca entra em HTML, `dangerouslySetInnerHTML`, título, `console.*` nem armazenamento do navegador.
4. **Resposta de reenvio igual para todos:** a interface não distingue conta existente de inexistente.
5. **Link só para a origem configurada:** o domínio do link vem de `Web:BaseUrl`, nunca de cabeçalho da requisição (`Host`, `Origin`, `X-Forwarded-Host`).

Modos de falha:

- **Link aberto em outro navegador ou dispositivo:** funciona (o token vale por si); se a sessão de outra conta estiver aberta, a tela segue funcionando com ou sem sessão, como hoje.
- **Fragmento com token de outra finalidade** (verificação na tela de redefinição): o servidor recusa como token inválido, com a mensagem de hoje.
- **Fragmento enorme, repetido ou com Unicode:** recusado pela checagem de formato antes de tocar no campo.
- **Link já usado ou vencido:** o servidor responde como hoje (erro de token), sem pista sobre a conta.
- **`replaceState` falha ou é bloqueado:** o token fica no campo, a pessoa pode seguir; nada é gravado em outro lugar.
- **Duas abas com o mesmo link:** a segunda confirmação falha por token já usado, com a mensagem de hoje.
- **`Web:BaseUrl` com barra final ou caixa diferente:** normalizada antes de montar o link.
- **Reenvio por duplo clique:** um clique, um pedido (botão desabilitado durante o pedido e na espera).

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- O token fica visível no campo até a confirmação (na tela e para quem estiver olhando); é o preço de não confirmar automaticamente.
- Quem abre o link em um dispositivo diferente do cadastro ainda precisa entrar de novo.
- A espera de 60 s do botão é só da interface: recarregar a página a reinicia (o limite real é o servidor).

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Link no e-mail com `Web:BaseUrl` | teste de backend dos dois e-mails (token só no fragmento) | pôr o token em query string: falha |
| 5: origem do link | teste com `Host` e `X-Forwarded-Host` hostis | usar o `Host` da requisição: falha |
| 1: fragmento lido e removido | teste RTL com `#token=` nas duas telas | não chamar `replaceState`: o endereço mantém o token, falha |
| 2: sem confirmar sozinha | teste RTL: nenhuma chamada de API antes do clique | submeter ao carregar: falha |
| Formato inválido ignorado | teste RTL com casos hostis (curto, longo, Unicode, parâmetros extras) | aceitar qualquer valor: falha |
| 3: sem armazenamento nem log | teste RTL espiando `Storage`, `console` e título | gravar o token em `sessionStorage`: falha |
| 4: reenvio igual | teste RTL com resposta de conta existente e inexistente | mensagem diferente por resposta: falha |
| Espera, duplo clique e `429` | testes RTL com relógio simulado | remover a espera ou o bloqueio: falha |
| Configuração em `Production` | teste de inicialização sem `Web:BaseUrl` | remover a regra: passa a subir, falha |
| Fluxo real no navegador | verificação manual | não se aplica |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: links nos e-mails, `Web:BaseUrl` e a regra do fragmento.
- `docs/capabilities/web-interface/README.md`: leitura do fragmento, reenvio da verificação e as limitações.
- `README.md` (raiz): Current Scope; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/running-locally.md`: como seguir o link do log em desenvolvimento.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
