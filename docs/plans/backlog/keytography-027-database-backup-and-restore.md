---
id: keytography-027
status: backlog
type: feat
requires_pull_request: true
expected_version_impact: minor
actual_version_impact: pending
priority: high
sequence: 28
depends_on: [keytography-026]
authorized_capabilities:
  - docs/capabilities/authentication-and-users/README.md
decision_records: []
validation:
  - "CI: ida e volta de backup e restauração com dados reais no teste de fumaça"
  - "dotnet test (governança documental)"
  - "verificação manual: backup, restauração em um volume novo e uso do sistema restaurado, seguindo o guia"
documentation_updates:
  - README.md
  - docs/capabilities/authentication-and-users/README.md
  - docs/guides/deployment.md
  - docs/STATUS.md
  - docs/ROADMAP.md
---

# Backup e restauração do banco

## Objective

Garantir que o banco do Keytography possa ser copiado de forma consistente, cifrada e com retenção, e restaurado de forma testada, sem que a chave de recuperação do cofre fique junto do backup e sem que uma restauração reative sessões ou tokens antigos.

## Context

O banco SQLite é o único lugar onde vivem contas, cofres cifrados, sessões e tokens. Depois do `026` ele fica em um volume do VPS: se o disco ou o servidor se perde, perdem-se todas as senhas guardadas. O banco **não é inofensivo**: guarda hashes de senha, as DEKs cifradas, e título, login e campos adicionais das entradas em texto (só a senha da entrada é cifrada, limitação registrada na capability de interface); um backup é, portanto, dado sensível.

Dois segredos fora do banco decidem o que um backup vale (ADR-0001): a **chave de recuperação** (`Recovery:PrivateKeyPem`) é necessária para redefinir a senha de quem a esqueceu sem perder o cofre, e **não pode ficar junto do backup do banco**; já `Jwt:Key` só invalida sessões se se perder. Restaurar um banco antigo pode ressuscitar sessões já revogadas, tokens de redefinição já usados e senhas já trocadas: a restauração precisa neutralizar isso.

Candidata técnica (confirmada na ativação, é detalhe de implementação dentro da decisão aprovada): serviço de backup em contêiner próprio com a ferramenta de linha de comando do SQLite (`.backup`) e cifragem com `age` (chave pública do dono; a privada fica fora do servidor). Alternativas se a ativação preferir: `openssl` com senha, ou GPG.

Toca dados sensíveis, segredos e estado compartilhado: passa pelo [Design Gate](../README.md#design-gate) — o usuário aprova `Invariants And Failure Modes` antes da ativação.

## Scope

- **Serviço de backup no `compose.yaml`:** execução diária em horário configurável, cópia consistente com o banco em uso (backup online do SQLite, não cópia de arquivo), `PRAGMA integrity_check` na cópia, cifragem, nome com data e hora UTC, escrita em arquivo temporário e renomeação atômica.
- **Retenção:** guarda os últimos N backups diários e M semanais (configuráveis); a limpeza só roda **depois** de um backup novo verificado e **nunca** remove o último backup verificado.
- **Cifragem obrigatória em `Production`:** sem destinatário configurado o serviço recusa gravar; nenhum arquivo em texto puro fica no disco.
- **Script de restauração** (`deploy/`): para a API, **move o banco atual de lado** (nunca apaga), decifra e confere a cópia, **revoga todas as sessões e apaga os tokens não usados** da cópia antes de a API subir, sobe e confere `/health`.
- **Saúde do backup:** o serviço registra o instante do último sucesso e fica `unhealthy` no Compose se passou de 36 h sem backup novo (sem alerta externo).
- **Guia (`docs/guides/deployment.md`):** como configurar a chave pública, onde guardar a privada, como guardar a **chave de recuperação em outro lugar** (offline), como copiar os backups para fora do servidor (rsync ou `rclone`, a cargo do operador), como restaurar e como ensaiar a restauração periodicamente.
- **Ida e volta no CI:** estende o teste de fumaça do `026`: criar usuário e entrada pela API, fazer backup, restaurar em um volume novo e conferir que o login entra, a senha da entrada decifra, as sessões antigas estão revogadas e os tokens não usados sumiram.
- Provas por mutação na `Verification Matrix`.

## Out Of Scope

- Cópia automática para fora do servidor, armazenamento em nuvem e agendamento no provedor.
- Recuperação a um ponto no tempo (fluxo contínuo de WAL, Litestream) e restauração parcial por usuário.
- Alertas externos de falha de backup.
- Rotação da chave de cifragem dos backups ou da chave de recuperação.
- Mudar a API, o esquema do banco ou o modelo de recuperação do ADR-0001.

## Approval

## Acceptance Criteria

- O backup diário gera um arquivo cifrado, com data e hora no nome, que o script de restauração decifra e cujo `integrity_check` retorna `ok`.
- Um backup feito com a API recebendo gravações restaura sem corrupção nem registros pela metade.
- Sem o destinatário de cifragem configurado em `Production`, nenhum arquivo é gravado e o serviço informa o erro.
- A retenção mantém N diários e M semanais e nunca remove o último backup verificado, inclusive quando o backup novo falha.
- Nenhum arquivo de backup, nem o script, nem os logs contém `Recovery:PrivateKeyPem` nem `Jwt:Key`.
- A restauração move o banco atual de lado, e depois dela: todas as sessões do banco restaurado estão revogadas, os tokens de verificação e de redefinição não usados foram removidos, o login com a senha existente funciona e a senha de uma entrada decifra.
- O serviço fica `unhealthy` quando passa de 36 h sem sucesso.
- A ida e volta roda no CI e passa; o guia foi seguido na verificação manual.
- `README.md` e capability refletem o estado real.
- O CI permanece verde.

## Validation

- Teste de ida e volta no CI (extensão do teste de fumaça do `026`); `dotnet test` para a governança documental.
- Verificação manual com banco descartável, seguindo o guia: backup, restauração em um volume novo e uso do sistema restaurado; o resultado vai para o `Outcome`. A **cópia para fora do servidor e o ensaio no VPS real** são do usuário.
- CI permanece verde.

## Invariants And Failure Modes

Invariantes:

1. **Backup completo e verificado, ou inexistente:** o arquivo só aparece com o nome final depois de copiado, conferido e cifrado; um backup parcial nunca é visto como válido.
2. **Backup nunca em texto puro nem com a chave de recuperação:** em `Production` não há arquivo legível sem a chave privada do dono; a chave de recuperação e `Jwt:Key` nunca entram no serviço de backup.
3. **Retenção nunca apaga o último bom:** a limpeza só roda depois de um backup novo verificado e preserva sempre o mais recente verificado.
4. **A restauração nunca destrói o banco atual:** ele é movido de lado; apagá-lo é ação do operador.
5. **Restaurar nunca reativa acesso antigo:** sessões revogadas ou expiradas não voltam a valer, e tokens de redefinição e de verificação não usados não sobrevivem; os usuários entram de novo.
6. **O backup não atrapalha o sistema:** a cópia online espera pelo banco em vez de falhar ou travar a API por um tempo indefinido.
7. **Falha de backup é visível:** o serviço fica `unhealthy` e registra o motivo (sem dado sensível); não fica em silêncio.

Modos de falha:

- **Disco cheio no meio do backup:** o arquivo temporário é removido, o último bom permanece, a saúde fica ruim.
- **Corrupção do banco de origem:** o `integrity_check` falha, o backup não é publicado e a retenção não roda.
- **API gravando durante a cópia:** o backup online é consistente; o teste faz gravações concorrentes.
- **Restauração de um banco mais novo que o código** (ou o inverso): as migrações rodam na subida; o guia manda restaurar com a imagem da época ou aceitar a migração, e conferir `/health`.
- **Chave privada de cifragem perdida:** os backups ficam inúteis; o guia deixa isso explícito.
- **Chave de recuperação perdida ou de outra instalação:** o banco restaura e os usuários entram com a própria senha, mas a redefinição de senha não recupera os cofres; o guia explica e a ida e volta documenta o efeito.
- **Relógio do servidor errado:** nomes e retenção seguem o relógio do host; um relógio muito atrasado pode fazer a retenção confundir idade, sem apagar o último bom.
- **Restauração interrompida no meio:** o banco atual já está de lado; o guia diz como voltar a ele.
- **Dois backups ao mesmo tempo** (reinício do serviço): um bloqueio impede, e o segundo espera ou desiste.

## Known Limitations

Propostas; a aprovação de cada uma é registrada no `Approval` ao ativar o plano.

- Os backups ficam no mesmo servidor até o operador copiá-los para fora; um disco perdido leva banco e backups juntos. O guia trata isso como obrigação do operador.
- Perde-se até um dia de dados (um backup por dia) em um desastre.
- A restauração exige uma pequena indisponibilidade e que todos entrem de novo.
- Sem alerta ativo: a falha só aparece em `docker compose ps` e nos logs.
- Um backup sozinho nunca restaura o acesso de quem esqueceu a senha se a chave de recuperação se perdeu.

## Verification Matrix

| Invariante ou critério | Teste ou verificação | Prova de que falha sem o comportamento |
| --- | --- | --- |
| 1: backup completo ou inexistente | teste de ida e volta com falha injetada no meio da cópia | publicar antes de conferir: arquivo parcial visível, falha |
| 2: cifrado e sem a chave de recuperação | teste que procura valores sentinela e confere que o arquivo não abre sem a chave | gravar em texto puro ou incluir a chave: falha |
| 3: retenção | teste com vários backups e um novo com falha | limpar antes de verificar: o último bom some, falha |
| 4: banco atual preservado | teste da restauração conferindo o arquivo movido | sobrescrever o banco: falha |
| 5: nada antigo reativado | ida e volta: sessão ativa e token pendente antes do backup, ambos inutilizados depois | pular a revogação: sessão volta a valer, falha |
| 6: sem travar a API | teste com gravações concorrentes durante o backup | cópia de arquivo em vez de backup online: banco inconsistente, falha |
| 7: saúde | teste com último sucesso antigo | remover a checagem: continua `healthy`, falha |
| Senha da entrada decifra e login entram | ida e volta no CI | restaurar sem os dados do cofre: falha |
| Guia seguido | verificação manual | não se aplica |

## Documentation Updates

- `docs/guides/deployment.md`: seção de backup, restauração, guarda das chaves e ensaio periódico.
- `docs/capabilities/authentication-and-users/README.md`: efeito da restauração sobre sessões, tokens e a chave de recuperação.
- `README.md` (raiz): Current Scope e Quick Start (backup); Stack, se a ferramenta de cifragem entrar na imagem.
- `docs/STATUS.md` e `docs/ROADMAP.md`: status do plano e fim da etapa Produção.

## Outcome
