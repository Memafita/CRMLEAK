# Segurança

## Implementado

- Cookie de sessão `HttpOnly`, `Secure` e `SameSite=Strict`.
- Assinatura HMAC da sessão com `SESSION_SECRET`.
- Service role key do Supabase usada somente no backend Netlify.
- Frontend sem token administrativo, sem CDN e sem scripts de terceiros.
- Validação/normalização no backend.
- Escape de HTML no frontend para dados renderizados.
- Content Security Policy e headers de segurança no `netlify.toml`.
- Exclusão lógica sincronizável via `deleted_at`.
- RLS habilitado no Supabase sem policy pública.

## Segredos que nunca devem ir para o GitHub

- `SUPABASE_SERVICE_KEY`
- `SESSION_SECRET`
- `ADMIN_PASSWORD_HASH` se você quiser evitar exposição do hash
- qualquer arquivo `.env` real

## Recomendação para revisão sênior

Use somente `ADMIN_PASSWORD_HASH`. A aplicação não exige e não recomenda senha administrativa em texto puro.

## Rotação

Rotacione imediatamente qualquer segredo que tenha aparecido em print, vídeo, conversa, commit público ou deploy compartilhado.

## Próximo nível para SaaS multiempresa

- Supabase Auth ou provedor OIDC.
- Tabelas `workspaces`, `workspace_members` e `roles`.
- Auditoria por usuário para criação, edição, exclusão, login e exportação.
- Política de retenção e descarte por workspace.
- Backups automatizados e monitoramento de erros.
