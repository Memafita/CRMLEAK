# Plano de Testes

## 1. Testes automatizados

Executar:

```bash
npm test
```

Valida:

- sintaxe da Netlify Function;
- sintaxe do JavaScript embutido no `index.html`;
- presença de estrutura mínima no `schema.sql`;
- login com hash PBKDF2;
- criação e leitura de sessão por cookie.

## 2. Teste de ambiente

### `/api/health`

Abrir:

```text
https://SEU-SITE.netlify.app/api/health
```

Resultado esperado:

```json
{
  "ok": true,
  "service": "leak-stop-crm-api",
  "supabaseConfigured": true,
  "authConfigured": true
}
```

## 3. Fluxo de autenticação

1. Abrir o CRM.
2. Clicar em **Entrar**.
3. Informar `ADMIN_EMAIL` e senha real correspondente ao hash.
4. Resultado esperado: status de sessão ativa.
5. Clicar em **Sair**.
6. Resultado esperado: sessão encerrada.

## 4. CRUD de lead

1. Criar lead com nome do negócio.
2. Criar lead com telefone, e-mail, segmento, origem, valor e observação.
3. Editar status para `Proposta enviada`.
4. Editar status para `Cliente ganho` e confirmar métrica de receita.
5. Excluir lead.
6. Resultado esperado: lead some da lista e não retorna após sync.

## 5. Sincronização

1. Fazer login no navegador A.
2. Criar lead e clicar em **Sync**.
3. Abrir Supabase > Table Editor > `leads`.
4. Confirmar registro com o mesmo `organization`.
5. Abrir navegador B ou aba anônima, fazer login e clicar em **Sync**.
6. Confirmar que o lead aparece.
7. Excluir no navegador B e sincronizar.
8. Sincronizar no navegador A.
9. Confirmar que o lead excluído não volta.

## 6. Offline-first

1. Criar lead sem internet ou com API indisponível.
2. Recarregar a página.
3. Confirmar que o lead continua localmente.
4. Restaurar internet.
5. Fazer login e sincronizar.
6. Confirmar registro no Supabase.

## 7. Exportação CSV

1. Criar dois leads reais de teste.
2. Clicar em CSV.
3. Abrir arquivo exportado.
4. Confirmar que contém apenas campos esperados.
5. Confirmar que não há dados seed/fake.

## 8. Segurança manual

- Inspecionar frontend: não deve haver `SUPABASE_SERVICE_KEY`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` ou token administrativo no HTML.
- Verificar DevTools/Network: login retorna cookie HttpOnly; senha não aparece em localStorage.
- Verificar headers com ferramenta de inspeção: CSP, HSTS, nosniff e frame deny.
- Confirmar que `/.env`, `.env` ou valores reais não estão no GitHub.
