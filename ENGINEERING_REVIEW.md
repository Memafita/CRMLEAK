# Engineering Review — Leak Stop CRM

## Objetivo do produto

Aplicação CRM para registrar e acompanhar leads comerciais reais. O sistema não inclui dados de demonstração, não cria receita fictícia e não usa mensagens automáticas para simular atividade.

## Escopo aprovado desta versão

- Single workspace/admin.
- Login administrativo com senha hash PBKDF2 no backend.
- Sessão em cookie HttpOnly/Secure/SameSite=Strict.
- CRUD local de leads com sincronização Supabase quando autenticado.
- Exportação CSV operacional.
- PWA/offline-first para continuidade de uso quando a rede falhar.
- Exclusão lógica por `deleted_at` para resolver conflitos entre dispositivos.

## Fora do escopo declarado

- Multiempresa/SaaS com múltiplos usuários.
- Controle de papéis por usuário.
- Auditoria por pessoa logada.
- Integrações automáticas com WhatsApp Business API.
- Garantia de vendas, faturamento ou conversão.

## Controles técnicos implementados

### Frontend

- JavaScript vanilla no `index.html`.
- Sem bibliotecas externas, CDN, fontes remotas ou scripts de terceiros.
- Dados renderizados com escape HTML.
- Validação básica de campos antes de salvar.
- Sem base seed/fake.

### Backend

- Netlify Function única em `netlify/functions/api.js`.
- Rotas: `/api/health`, `/api/login`, `/api/logout`, `/api/session`, `/api/sync`.
- Normalização de payload no servidor.
- Limite de payload de 1 MB.
- Comparação de segredo em tempo constante.
- Senha administrativa exigida como `ADMIN_PASSWORD_HASH`.
- `SESSION_SECRET` mínimo de 32 caracteres.

### Banco

- Tabela `public.leads` com chave composta `(workspace_id, id)`.
- Índices por workspace/status, workspace/updated_at e workspace/deleted_at.
- RLS habilitado sem policies públicas.
- Service role key usada somente no backend.

### Segurança HTTP

- CSP restritiva.
- `X-Frame-Options: DENY`.
- `X-Content-Type-Options: nosniff`.
- `Referrer-Policy: strict-origin-when-cross-origin`.
- `Permissions-Policy` bloqueando permissões não usadas.
- HSTS configurado para produção Netlify.

## Riscos conhecidos e mitigação

| Risco | Mitigação atual | Próximo passo se virar SaaS |
|---|---|---|
| Uma única conta admin | Senha forte + cookie seguro | Supabase Auth/OIDC e RBAC |
| Dados locais no navegador | Aviso para não inserir dados sensíveis | Criptografia local ou server-only mode |
| Sem rate limit persistente | Delay em login inválido e segredo forte | Rate limit por IP/workspace em storage externo |
| Auditoria não usada no fluxo atual | Schema reservado | Gravar eventos com usuário real após Auth |
| Perda de dados local antes do sync | Offline-first + sync manual | Fila persistente com observabilidade |

## Comandos de verificação

```bash
npm test
node --check netlify/functions/api.js
```

## Critério de aceite técnico

A versão deve ser considerada pronta para ambiente controlado quando:

1. `npm test` passar.
2. `/api/health` retornar `ok: true` e configurações obrigatórias como true.
3. Login funcionar com `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH`.
4. Lead criado no frontend aparecer em `public.leads` após sync.
5. Edição de status atualizar `updated_at` e refletir em outro navegador autenticado.
6. Exclusão não retornar após sincronização em outro dispositivo.
7. CSV exportar somente dados cadastrados pelo usuário.
