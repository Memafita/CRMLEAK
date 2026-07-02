# Setup do zero — Leak Stop CRM

Este roteiro assume criação limpa de Supabase, Netlify e repositório GitHub.

## 1. Repositório

1. Criar um repositório novo no GitHub.
2. Enviar os arquivos extraídos do pacote `leak-stop-crm-review-ready.zip` para a raiz.
3. Não enviar `.env` real.
4. Não enviar ZIP antigo dentro do repositório.

## 2. Supabase

1. Criar projeto Supabase.
2. Abrir SQL Editor.
3. Rodar `schema.sql`.
4. Copiar:
   - `SUPABASE_URL`;
   - `service_role key` para `SUPABASE_SERVICE_KEY`.

## 3. Senha administrativa

Em ambiente confiável com Node.js:

```bash
node tools/hash-password.js "SUA-SENHA-FORTE-COM-12-OU-MAIS-CARACTERES"
```

Copiar a saída para `ADMIN_PASSWORD_HASH`.

Não use gerador online público para senha real.

## 4. Netlify

1. Criar novo site a partir do GitHub.
2. Build command: vazio.
3. Publish directory: `.`
4. Functions directory: `netlify/functions`.
5. Environment variables:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_KEY=SUA_SERVICE_ROLE_KEY
SESSION_SECRET=SEGREDO-ALEATORIO-COM-32-OU-MAIS-CARACTERES
ADMIN_EMAIL=admin@suaempresa.com
ADMIN_PASSWORD_HASH=pbkdf2_sha256$250000$...
ALLOWED_ORIGINS=https://SEU-SITE.netlify.app
WORKSPACE_ID=crm-principal
SESSION_TTL_SECONDS=43200
```

6. Deploy.

## 5. Validação pós-deploy

1. Abrir `/api/health`.
2. Confirmar `supabaseConfigured: true`.
3. Confirmar `authConfigured: true`.
4. Entrar no CRM.
5. Criar lead de teste.
6. Sincronizar.
7. Conferir no Supabase.
8. Excluir lead de teste.
9. Sincronizar novamente.

## 6. Critério de não aprovação

Não liberar se qualquer item ocorrer:

- `/api/health` não retorna `ok: true`.
- Frontend contém qualquer segredo.
- Login funciona sem `ADMIN_PASSWORD_HASH`.
- Lead não aparece no Supabase após sync.
- Lead excluído volta após sincronizar.
- Há dados fictícios ou métricas inventadas na tela.
