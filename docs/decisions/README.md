# Architecture Decision Records

ADRs preservam decisões duráveis que afetam mais de uma capability. Não são notas de release nem diário de implementação.

## Registradas

- [ADR-0001: Criptografia do cofre com chave dupla e recuperação de acesso](./ADR-0001-vault-encryption-and-recovery.md)
- [ADR-0002: Cache em memória da DEK por sessão](./ADR-0002-dek-session-cache.md)
- [ADR-0003: Recálculo retroativo de avaliação de senha via decifragem em lote pela chave de recuperação](./ADR-0003-retroactive-evaluation-bulk-recovery-decrypt.md)
- [ADR-0004: Contrato OpenAPI versionado como fonte dos clientes, com guarda contra drift](./ADR-0004-versioned-openapi-contract.md)
- [ADR-0005: Modelo de sessão do cliente web e direção para sessões gerenciadas pelo backend](./ADR-0005-client-session-model-and-backend-managed-sessions.md) — **substituído pelo ADR-0006**
- [ADR-0006: Sessões gerenciadas pelo backend, com refresh em cookie `HttpOnly` e DEK atrelada à sessão](./ADR-0006-backend-managed-sessions.md)
- [ADR-0007: Tratamento de segredos no cliente web](./ADR-0007-web-client-secret-handling.md)
- [ADR-0008: Troca de senha autenticada — DEK obtida pela senha atual e efeito sobre sessões](./ADR-0008-authenticated-password-change.md)
- [ADR-0009: Topologia e configuração de produção](./ADR-0009-production-topology-and-configuration.md)
- [ADR-0010: Entrega de e-mail em segundo plano e política de falha](./ADR-0010-background-email-delivery.md)
- [ADR-0011: Links nos e-mails com o token no fragmento e confirmação só por ação da pessoa](./ADR-0011-email-links-token-in-fragment.md)
