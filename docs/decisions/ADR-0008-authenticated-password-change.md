# ADR-0008: Troca de senha autenticada — DEK obtida pela senha atual e efeito sobre sessões

## Context

A troca de senha por um usuário já autenticado precisa gerar uma nova cópia "do dono" da DEK, cifrada com a chave derivada da nova senha. O [ADR-0001](./ADR-0001-vault-encryption-and-recovery.md) descreve um fluxo único para "troca/recuperação" que desfaz a DEK pela **cópia de recuperação** (chave privada do sistema). Na recuperação isso é inevitável: a senha antiga foi esquecida. Na troca autenticada não é: o pedido traz a senha atual.

Depois do ADR-0001, a DEK passou a ficar em cache **por sessão** ([ADR-0006](./ADR-0006-backend-managed-sessions.md), item 6) e a sessão passou a depender do carimbo de segurança do usuário (item 11). Isso também exige decidir o que acontece com as sessões na troca.

Decisões confirmadas pelo usuário em 2026-12-13, na revisão do plano `keytography-012`. A implementação é desse plano.

## Decision

1. **A troca autenticada obtém a DEK pela cópia do dono**, com a senha atual informada no pedido (o mesmo caminho do login). Não usa a chave de recuperação nem depende da DEK em cache.
2. **A DEK não muda.** São gravados, em uma única transação: a nova cópia do dono (salt novo), o hash da nova senha, o hash anterior no histórico e um novo carimbo de segurança. A cópia de recuperação não é tocada.
3. **Sessões:** todas as outras sessões do usuário são revogadas, com o motivo `PasswordChange`, e suas DEKs saem da memória depois da gravação. A sessão que fez a troca continua válida e recebe o carimbo novo na mesma transação.
4. **Links de redefinição de senha ainda não usados** deixam de valer na mesma transação.
5. **A gravação é condicional:** se o carimbo mudou entre a verificação da senha e a gravação (outra troca ou uma redefinição), a troca não é gravada. Uma redefinição de senha nunca é desfeita nem recusada por causa de uma troca.

A recuperação de senha (`POST /auth/reset-password`) continua como no ADR-0001.

## Consequences

- A chave privada de recuperação, o segredo de maior valor do sistema, não entra em um fluxo que não precisa dela.
- A troca funciona mesmo depois de um reinício do servidor (cache de DEK vazio). Ela **não** repõe a DEK da sessão no cache: continua não existindo "desbloqueio" sem novo login (ADR-0006, item 6).
- Quem sabe a senha atual consegue a troca; a verificação da senha passa a ser um ponto onde ela pode ser adivinhada por quem tenha um access token válido, sem limite de tentativas. **Atualização (2027-01-01, `keytography-023`):** a troca de senha passou a ter limite de tentativas por usuário (`429` antes de a senha atual ser verificada), como descreve a [capability de autenticação](../capabilities/authentication-and-users/README.md).
- O cookie de refresh da sessão atual não é rotacionado pela troca: um cookie dessa sessão que já tenha sido roubado continua valendo até a detecção de reuso, o logout ou a expiração.

## Alternatives Considered

- **Usar a DEK em cache da sessão** (texto original do plano `012`): rejeitada — falha depois de um reinício do servidor sem necessidade, e trata um cache volátil como fonte da chave.
- **Usar a cópia de recuperação** (leitura literal do ADR-0001): rejeitada — usa a chave mestra em um fluxo em que o próprio usuário fornece a senha.
- **Manter as outras sessões abertas:** rejeitada — quem troca a senha por suspeitar de acesso indevido esperaria que o acesso caísse.
- **Encerrar também a sessão atual:** rejeitada — obrigaria a novo login sem ganho relevante, já que a pessoa acabou de provar que conhece a senha.

## Canonical Links

- [docs/decisions/ADR-0001-vault-encryption-and-recovery.md](./ADR-0001-vault-encryption-and-recovery.md)
- [docs/decisions/ADR-0006-backend-managed-sessions.md](./ADR-0006-backend-managed-sessions.md)
- [docs/capabilities/authentication-and-users/README.md](../capabilities/authentication-and-users/README.md)
- [docs/plans/README.md](../plans/README.md) (o plano `keytography-012` implementou esta decisão)
