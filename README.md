# Leak Stop CRM — versão para revisão técnica

CRM comercial offline-first com frontend estático em `index.html`, API serverless no Netlify e persistência no Supabase. Não contém leads fictícios, métricas inventadas ou dados demonstrativos: todos os indicadores são calculados somente a partir dos dados inseridos pelo usuário.

## Arquitetura

- **Frontend:** `index.html` com JavaScript vanilla, sem CDN e sem dependências externas.
- **API:** `netlify/functions/api.js`.
- **Autenticação:** sessão por cookie `HttpOnly`, `Secure`, `SameSite=Strict`, assinado com `SESSION_SECRET`.
- **Banco:** Supabase/PostgreSQL via service role key somente no backend.
- **Offline-first:** dados ficam localmente no navegador e sincronizam quando há sessão e internet.
- **Exclusão:** tombstones (`deleted_at`) para evitar retorno de leads apagados em outro dispositivo.

## Variáveis de ambiente no Netlify

Obrigatórias:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_KEY=SUA_SERVICE_ROLE_KEY
SESSION_SECRET=gere-um-segredo-aleatorio-com-32-ou-mais-caracteres
ADMIN_EMAIL=admin@suaempresa.com
ADMIN_PASSWORD_HASH=pbkdf2_sha256$250000$...
ALLOWED_ORIGINS=https://SEU-SITE.netlify.app
```

Opcional:

```env
WORKSPACE_ID=crm-principal
SESSION_TTL_SECONDS=43200
```

A aplicação exige `ADMIN_PASSWORD_HASH`. Não há senha administrativa em texto puro no código nem no frontend.

## Gerar senha hash

Em uma máquina com Node.js:

```bash
node tools/hash-password.js "sua-senha-forte-com-12-ou-mais-caracteres"
```

Copie a saída para `ADMIN_PASSWORD_HASH` no Netlify. Não use sites aleatórios para gerar hash de senha.

## Banco de dados

1. Abra o Supabase.
2. Vá em **SQL Editor**.
3. Execute o conteúdo de `schema.sql`.
4. Confirme que a tabela `public.leads` foi criada.

## Deploy Netlify

Configuração esperada:

- Build command: vazio.
- Publish directory: `.`
- Functions directory: `netlify/functions`

O `netlify.toml` já define isso.

## Testes locais

```bash
npm test
```

Os testes verificam sintaxe do backend, sintaxe do JavaScript do `index.html`, estrutura mínima do schema e fluxo básico de login/sessão.

## Importante sobre GitHub/Netlify

Não suba um `.zip` dentro do repositório esperando o Netlify extrair automaticamente. O Netlify publica os arquivos da raiz do repositório. Portanto, suba os arquivos extraídos na raiz.

## Limites declarados do MVP

- Single workspace/admin.
- Para SaaS multiempresa, adicionar usuários, papéis, auditoria por usuário e políticas de retenção por cliente.
- Dados locais no navegador dependem da segurança do dispositivo e do navegador.
- A ferramenta não garante vendas ou faturamento; apenas organiza o processo comercial.
