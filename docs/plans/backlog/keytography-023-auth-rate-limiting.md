---
id: keytography-023
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: high
sequence: 24
depends_on: [keytography-022]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
decision_records: []
validation:
  - "dotnet test (testes novos do limitador; os testes atuais continuam passando; governança documental)"
  - "web/: npm test, lint, format:check e build; api:types sem drift"
  - "verificação manual: estourar o limite de cada endpoint e ver a mensagem na interface, com banco descartável"
  - "CI permanece verde"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/capabilities/web-interface/README.md
  - docs/reference/openapi.json
  - web/src/api/schema.d.ts
  - docs/guides/running-locally.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Limite de tentativas nos endpoints de autenticação

## Objective

Impedir tentativa em massa de senha, de token e de cadastro, e o uso da API para encher a caixa de e-mail de terceiros, limitando as requisições aos endpoints de autenticação por endereço do cliente e por endereço mais conta, antes que o envio real de e-mail (024) exista.

## Context

Hoje nada limita tentativas: `login`, `register`, `verify-email`, `forgot-password`, `reset-password` e `change-password` aceitam qualquer ritmo, e a [capability de autenticação](../../capabilities/authentication-and-users/README.md) registra a limitação aceita de que quem tem um access token válido pode tentar adivinhar a senha atual de `change-password`. Com e-mail real (024), `register` e `forgot-password` passariam a poder mandar e-mail a um endereço de terceiros em qualquer volume. As senhas passam pelo Argon2id, caro de propósito: um fluxo de `login` ou `register` sem limite também é uma forma de esgotar a CPU do servidor.

O limitador vem do ASP.NET Core (`Microsoft.AspNetCore.RateLimiting`, já no framework: **nenhum pacote novo**) e guarda o estado na memória do processo, coerente com a instância única decidida para a implantação ([ADR-0002](../../decisions/ADR-0002-dek-session-cache.md) já assume cache por processo). O endereço do cliente vem da configuração de proxy confiável do `022`. Limitar **só por conta** foi descartado de propósito: deixaria um atacante bloquear a vítima de entrar; por isso o limite por conta vem sempre combinado com o endereço.

Toca autenticação e estado compartilhado: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Limitador no pipeline**, executado **antes** de ler o corpo, de consultar o banco e de calcular qualquer hash, em: `POST /auth/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` (anônimos, por endereço do cliente e por endereço + identificador informado) e `POST /auth/change-password` (autenticado, por usuário). `refresh`, `logout` e o restante não entram (dependem de cookie ou token válido e têm custo baixo).
- **Dois níveis encadeados:** primeiro o limite por endereço (IPv6 agrupado por `/64`); só o que passa dele cria partição por identificador (hash do login ou e-mail normalizado e truncado), o que mantém a memória limitada.
- **Valores configuráveis** em `RateLimiting:*`, com padrão por endpoint e validação no startup (valor fora do intervalo aceito falha, como em `Sessions:*`). Padrões propostos: `login` 10 por 15 min por endereço e 5 por 15 min por endereço + identificador; `register` 5 por hora por endereço; `forgot-password` 5 por hora por endereço e 3 por hora por endereço + e-mail; `verify-email` e `reset-password` 10 por 15 min por endereço; `change-password` 5 por 15 min por usuário.
- **Resposta `429`** com `Retry-After` (segundos) e o mesmo corpo de problema genérico, sem dizer qual limite estourou nem se a conta existe.
- **Contrato:** `429` declarado nos endpoints limitados; `docs/reference/openapi.json` e `web/src/api/schema.d.ts` regenerados (ADR-0004).
- **Interface web:** mensagem em `pt-BR` para `429` em login, cadastro, verificação, esqueci e redefinir senha e troca de senha ("Muitas tentativas. Tente novamente em alguns minutos."), usando `Retry-After` quando houver. Um `429` nunca derruba a sessão, nunca é tratado como "credenciais inválidas" e, na troca de senha, diz que **nada foi alterado** (diferente do "pode ter sido alterada" de rede e `5xx`).
- Os testes atuais (que fazem muitos logins do mesmo endereço) sobem os tetos pela configuração de teste, **sem desligar** o limitador.
- Provas por mutação na `Verification Matrix`.

## Out Of Scope

- Bloqueio de conta (lockout), CAPTCHA, listas de endereços, reputação de IP, WAF ou limite no proxy.
- Limite distribuído entre instâncias e persistência do estado entre reinícios.
- Teto global de concorrência para o hashing de senha.
- Limitar `refresh`, `logout`, `logout-all`, `me` e as rotas do cofre.
- Envio de e-mail e o teto de envios por destinatário (024).

## Approval

## Acceptance Criteria

- Passado o limite de cada endpoint listado, a requisição seguinte responde `429` com `Retry-After`; as que ficam dentro do limite respondem como hoje.
- O limite por endereço vale para identificadores diferentes (varrer logins de um mesmo endereço é contido) e o limite por endereço + identificador vale para endereços diferentes **sem** afetar quem usa um endereço novo (um atacante não bloqueia a vítima de outro endereço).
- Uma requisição recusada pelo limite não lê o corpo, não consulta o banco e não executa hash de senha.
- `429` de `forgot-password`, `login` e `register` é idêntico para conta existente e inexistente.
- `POST /auth/change-password` acima do limite não chega a verificar a senha atual.
- `openapi.json` e `schema.d.ts` regenerados e sem drift; a interface mostra a mensagem de `429` em cada tela afetada, sem mudar a sessão.
- A configuração fora do intervalo aceito falha ao subir; os 194 testes de backend e os 719 da interface continuam passando.
- O `README.md` da raiz reflete o estado real (limites e configuração).
- O CI permanece verde.

## Validation

- `dotnet test`; `npm test`, `lint`, `format:check`, `build` e `api:types` em `web/`.
- Verificação manual com banco descartável: estourar o limite de `login` e de `forgot-password` e ver a mensagem na interface; o resultado vai para o `Outcome`.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **O limite nunca revela conta:** `429` depende só do endereço e do identificador que o cliente mandou, nunca de a conta existir ou de a senha estar certa.
2. **Ninguém bloqueia a vítima:** o limite por identificador sempre inclui o endereço; um endereço diferente nunca é afetado pelo estouro de outro.
3. **Recusado é barato:** quem passou do limite não custa leitura de corpo, consulta ao banco nem Argon2id.
4. **Memória limitada:** o número de partições não cresce sem limite com identificadores inventados (o nível por endereço vem primeiro, partição ociosa expira, identificador é hash de tamanho fixo).
5. **Endereço confiável:** o endereço usado é o que a configuração de proxy do `022` entrega; um `X-Forwarded-For` forjado não muda de partição.
6. **Limite não derruba sessão nem vira "senha errada":** `429` nunca é lido pela interface como 401, credencial inválida ou falha de rede.
7. **Quem está dentro do limite não percebe:** o comportamento, as mensagens e os códigos dos endpoints dentro do limite são os de hoje.

Modos de falha:

- **Reinício:** o estado zera (um atacante ganha uma janela nova); aceito, ver `Known Limitations`.
- **Muitos endereços (botnet) ou IPv6 rotativo:** o agrupamento por `/64` contém o segundo; o primeiro não é contido por este plano.
- **Vários usuários atrás de um mesmo endereço (NAT, escritório):** compartilham o limite por endereço; os padrões são folgados o bastante para uso normal e configuráveis.
- **Relógio:** a janela não deve depender do relógio de parede (mudança de hora não abre nem fecha janela); a implementação confirma que o limitador do framework já garante isso e, se não garantir, registra a diferença em `Implementation Clarifications`.
- **Requisições simultâneas no limite:** N requisições concorrentes nunca passam do limite configurado (teste com concorrência real, não só em sequência).
- **Identificador hostil** (vazio, enorme, com caracteres de controle ou Unicode equivalente): normalizado e reduzido a hash de tamanho fixo antes de virar chave.
- **Resposta `429` perdida ou repetida pelo cliente:** a interface não reenvia sozinha; o `Retry-After` só informa.
- **Troca de senha com `429`:** a senha não foi verificada nem alterada; a mensagem diz isso.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Estado em memória: reinício zera os contadores; só vale para uma instância.
- Não contém um ataque distribuído por muitos endereços (só custo e ritmo por endereço).
- Sem teto global de concorrência para o Argon2id: muitos endereços diferentes ainda somam CPU.
- Quem compartilha endereço compartilha limite por endereço.
- O limite não fecha a limitação do `refresh` e do `logout`, que não são limitados.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| Limite por endpoint e `Retry-After` | teste de integração por endpoint, com tetos pequenos | remover a política de um endpoint: o `429` não vem, falha |
| 1: `429` idêntico para conta existente e inexistente | teste comparando status, cabeçalhos e corpo | usar o resultado da busca da conta na chave: diferença, falha |
| 2: sem bloquear a vítima | teste: endereço A estoura o identificador X; endereço B usa X normalmente | tirar o endereço da chave por identificador: B é bloqueado, falha |
| 3: recusado é barato | teste com hasher e contexto de banco que contam chamadas | mover o limitador para depois do hash: contador sobe, falha |
| 4: memória limitada | teste: milhares de identificadores de um endereço já limitado não criam partições | criar partição antes do nível por endereço: contagem cresce, falha |
| Concorrência no limite | teste com requisições simultâneas reais: passam no máximo o limite | trocar a contagem por leitura e escrita separadas: passa mais que o limite, falha |
| 5: proxy | teste com `X-Forwarded-For` de fora e de proxy declarado | confiar em qualquer origem: troca de partição, falha |
| 6 e a mensagem na interface | testes RTL por tela (`429` não encerra sessão; troca de senha diz "nada foi alterado") | tratar `429` como 401 ou como rede: falha |
| Contrato | `api:types` e teste de drift do OpenAPI | esquecer de regenerar: falha |
| 7: dentro do limite como hoje | os 194 e os 719 testes existentes | qualquer regressão falha |

## Documentation Updates

- `docs/capabilities/authentication-and-users/README.md`: política de limites, fim da limitação aceita de `change-password` sem limite de tentativas e as limitações novas.
- `docs/capabilities/web-interface/README.md`: tratamento de `429` nas telas de autenticação e de configurações.
- `docs/reference/openapi.json` e `web/src/api/schema.d.ts`: regenerados com o `429`.
- `README.md` (raiz): Current Scope (limite de tentativas) e configuração; Quick Start e Stack: constatação deliberada de que não mudam.
- `docs/guides/running-locally.md`: valores de `RateLimiting:*` e como estourar o limite para conferir.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano.

## Outcome
