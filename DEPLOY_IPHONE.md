# Deploy pelo iPhone 11

Esta versão é a de revisão técnica. Ela usa Supabase + Netlify Function + login seguro. Não é a versão local simples.

## O erro que estava acontecendo

No repositório anterior havia um `.zip` dentro do GitHub e o `index.html` da raiz chamava arquivos que não estavam presentes. O Netlify não extrai ZIP automaticamente quando ele está dentro do repositório. Ele publica os arquivos reais da raiz.

## Caminho correto pelo GitHub

1. Baixe o pacote `leak-stop-crm-review-ready.zip`.
2. Extraia os arquivos, se o iPhone permitir, ou envie os arquivos um por um pelo GitHub web.
3. Na raiz do repositório, deixe estes arquivos/pastas:
   - `index.html`
   - `netlify.toml`
   - `schema.sql`
   - `sw.js`
   - `manifest.webmanifest`
   - `icon.svg`
   - `privacidade.html`
   - `termos.html`
   - `README.md`
   - `SECURITY.md`
   - `DEPLOY_IPHONE.md`
   - `package.json`
   - pasta `netlify/functions/api.js`
   - pasta `tools/hash-password.js`
   - pasta `tests/run-tests.js`
4. Não deixe ZIP antigo dentro do repositório.
5. No Netlify, conecte o repositório.
6. Build command: vazio.
7. Publish directory: `.`
8. Functions directory: `netlify/functions`.

## Supabase

1. Abra o Supabase.
2. SQL Editor.
3. Cole o conteúdo do `schema.sql`.
4. Run.

## Netlify Environment Variables

Configure:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_KEY=SUA_SERVICE_ROLE_KEY
SESSION_SECRET=um-segredo-grande-aleatorio-com-32-ou-mais-caracteres
ADMIN_EMAIL=seu-email-admin
ADMIN_PASSWORD_HASH=pbkdf2_sha256$250000$...
ALLOWED_ORIGINS=https://SEU-SITE.netlify.app
WORKSPACE_ID=crm-principal
```

A aplicação exige `ADMIN_PASSWORD_HASH`. O hash é gerado com:

```bash
node tools/hash-password.js "sua-senha-forte-com-12-ou-mais-caracteres"
```

Não use gerador online aleatório para senha real. Se estiver apenas com iPhone, use um ambiente confiável como computador próprio, GitHub Codespaces privado ou peça para alguém de confiança executar o comando sem compartilhar a senha final em público.

## Teste final

1. Abra `/api/health` no navegador. Deve retornar JSON com `ok: true`.
2. Abra o CRM.
3. Clique em **Entrar**.
4. Entre com `ADMIN_EMAIL` e a senha configurada.
5. Cadastre um lead real de teste.
6. Toque em **Sync**.
7. Abra o Supabase e confirme que o lead apareceu em `public.leads`.
8. Exclua o lead de teste se não for dado real.
