# Keytography

> A arte de guardar suas chaves.

Gerenciador pessoal de contas e senhas: armazena credenciais com segurança, avalia a força de cada senha através de critérios modulares, e gera senhas fortes sob demanda.

Nome, tagline e direção visual estão documentados em [docs/guides/identity.md](./docs/guides/identity.md).

## Quick Start

Detalhes e pré-requisitos (incluindo os segredos locais exigidos pela API) em [docs/guides/running-locally.md](./docs/guides/running-locally.md).

**API (backend):**

```bash
dotnet run --project src/Keytography.Api
```

Sobe em `http://localhost:5247`; `GET /health` confirma que está de pé.

**Interface web** (em outro terminal, com a API rodando):

```bash
cd web
npm install
npm run dev
```

Abre em `http://localhost:5173`, na tela de login (se já houver sessão, o F5 a restaura e entra direto). Hoje a interface entrega a fundação (layout responsivo, temas, cliente de API tipado) e a autenticação (criar conta, verificar e-mail, entrar, redefinir senha, sessão que se renova sozinha e "Sair" que encerra a sessão no servidor); depois de entrar, o **Cofre** está na navegação (listar, criar, editar, lixeira e histórico de senhas, com a força da senha no detalhe) e a tela inicial ainda mostra só o estado do sistema. Em desenvolvimento a API não envia e-mail por padrão (`Email:Provider=Log`): o e-mail, com um link `…/verify-email#token=…` que abre a tela com o token preenchido, aparece no log do `dotnet run` (passo a passo em [docs/guides/running-locally.md](./docs/guides/running-locally.md#primeiro-acesso-na-interface-web)); para ver os e-mails de verdade, aponte a API para um SMTP local de captura ([Envio de e-mail](./docs/guides/running-locally.md#envio-de-e-mail-email)). A geração de senha está nos formulários, a conta em **Configurações** e, para o `Admin`, há a **Supervisão** (consulta somente leitura de outro cofre e recálculo das avaliações) — o que ainda falta está em [docs/ROADMAP.md](./docs/ROADMAP.md) e [docs/STATUS.md](./docs/STATUS.md).

## Current Scope

**Core/backend — implementado:**

- Autenticação de usuários multiusuário (roles `Admin` e `Member`), com sessões controladas pelo backend: access token curto, refresh rotativo em cookie `HttpOnly`, logout e revogação reais (a interface web usa isso desde `keytography-017`)
- CRUD de contas e senhas com criptografia e histórico
- Avaliação de força de senha por critérios modulares
- Geração de senhas fortes com exigência de força mínima

**Interface web — consolidada para esta fase:** fundação entregue (React + TypeScript + Vite, sistema de temas, i18n `pt-BR`, casca de layout responsiva, cliente tipado gerado do contrato da API) e autenticação (registro, verificação de e-mail, login, redefinição de senha, rotas protegidas e sessão gerenciada pela API: restauração por refresh, renovação silenciosa, logout real e aviso de troca de conta entre abas). O cofre (`keytography-009`): listar, criar, editar, excluir (mover para a lixeira com confirmação, restauração e exclusão definitiva com confirmação digitada), ver o histórico de senhas e copiar login e senha, com a senha oculta por padrão, revelação temporária e limpeza programada do clipboard; no detalhe, a força da senha (nota e critérios devolvidos pela API, `keytography-010`); e, nos formulários de criar e editar, o gerador de senha (tamanho, símbolos, caracteres ambíguos e nota mínima, `keytography-011`). Nas configurações de conta (`keytography-012`): perfil, ID da conta, troca de senha por quem está logado (que encerra as outras sessões) e sair de todos os dispositivos. A supervisão mínima do `Admin` (`keytography-013`): consultar, somente leitura, o cofre de outro usuário pelo ID da conta e recalcular as avaliações de senha; o painel completo (diretório de usuários e métricas) segue fora do escopo atual. As preferências de aparência (`keytography-018`), por navegador: tema, cor de destaque, avatar gerado com as iniciais do login e a lista do cofre em lista, tabela, cards ou blocos. A busca rápida do cofre (`keytography-019`), por título ou login, abre com Ctrl/Cmd+K, `/` ou o botão **Buscar**, e `n` cria uma entrada; os atalhos de uma tecla podem ser desligados em Configurações. A passada de polimento e acessibilidade (`keytography-014`): tela própria em `pt-BR` para endereço inexistente e para erro inesperado, título de aba por tela, foco no aviso de erro depois de um envio recusado, aviso de sucesso ao salvar uma entrada, borda dos campos e barra de força com contraste mínimo de 3:1, textos longos que quebram linha, barras lateral e superior fixas e foco devolvido ao fechar um diálogo. O acabamento de acessibilidade (`keytography-021`): link "Pular para o conteúdo" como primeiro item da área autenticada e foco no conteúdo a cada troca de tela, para o Tab não recomeçar pela barra lateral. Com isso a interface web está consolidada; Mobile e Desktop (e o `en`/`es`) podem ser planejados a partir daqui.

**Produção (em andamento, ver [docs/ROADMAP.md](./docs/ROADMAP.md)):** a API em `Production` ([ADR-0009](./docs/decisions/ADR-0009-production-topology-and-configuration.md), `keytography-022`) recusa subir com configuração de desenvolvimento ou insegura (chaves curtas, banco relativo, CORS e hosts abertos, proxy não declarado), funciona atrás de um proxy HTTPS (cookie de sessão sempre `Secure`, `X-Forwarded-*` só de proxies declarados, HSTS, cabeçalhos de segurança e `no-store` nas respostas com segredos) e responde `500` genérico a erros inesperados; a configuração exigida está em [docs/guides/running-locally.md](./docs/guides/running-locally.md#rodando-a-api-em-production). Os endpoints de autenticação limitam tentativas (`keytography-023`): login, cadastro, verificação de e-mail, "esqueci a senha", redefinição e troca de senha respondem `429` com `Retry-After` depois de passar do limite por endereço, por endereço + conta (login e e-mail) ou por usuário (troca de senha); os valores são configuráveis em `RateLimiting:*` ([docs/guides/running-locally.md](./docs/guides/running-locally.md#limite-de-tentativas-ratelimiting)) e a interface mostra "Muitas tentativas…". O envio real de e-mail (`keytography-024`, [ADR-0010](./docs/decisions/ADR-0010-background-email-delivery.md)): em `Production` a API só sobe com `Email:Provider=Smtp` (TLS obrigatório, usuário e senha, remetente válido) e entrega a verificação e a redefinição de senha por SMTP **em segundo plano** (a resposta não espera o provedor; fila em memória com novas tentativas e sem token, endereço nem senha em log); há `POST /auth/resend-verification` para quem perdeu o e-mail, um teto de 6 e-mails por hora por conta e finalidade, e o cadastro recusa endereço fora do formato (`400`). Os e-mails trazem um link para a interface com o token no fragmento do endereço (`keytography-025`, [ADR-0011](./docs/decisions/ADR-0011-email-links-token-in-fragment.md)): `Web:BaseUrl` (obrigatória em `Production`, `https`, igual a um item de `Cors:AllowedOrigins`) define o domínio do link, as telas de verificação e de redefinição preenchem o campo sem confirmar sozinhas, e `/verify-email` ganhou **Reenviar e-mail**. Implantação e backup ainda são planos em `backlog`: **a API ainda não deve ser exposta à internet**.

Out of scope for now: sincronização em nuvem, compartilhamento de senhas entre usuários, 2FA/TOTP embutido, extensão de navegador.

## Documentation

Para documentação completa, comece por [Start Here](./docs/START-HERE.md). O contrato da API consumido pelos clientes está em [docs/reference/](./docs/reference/README.md); as convenções de código de interface, em [docs/guides/web-frontend-conventions.md](./docs/guides/web-frontend-conventions.md).

## Stack

- **Backend:** C# / ASP.NET Core (.NET 10), Entity Framework Core + SQLite, MailKit 5.2.1 (envio de e-mail por SMTP).
- **Frontend web:** React + TypeScript + Vite, Tailwind CSS, React Hook Form + Zod (formulários), `cmdk` (busca rápida), com cliente de API tipado gerado do contrato OpenAPI versionado.

Ver [Selected Technology Direction](./docs/PROJECT-ARCHITECTURE.md#selected-technology-direction) para o detalhe e o raciocínio de cada escolha.

## License

[MIT](./LICENSE)
