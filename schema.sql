-- ============================================================
-- Leak Stop CRM - Schema Supabase/PostgreSQL
-- Execute no Supabase SQL Editor antes do deploy.
-- A aplicação acessa esta tabela somente pela Netlify Function.
-- ============================================================

create table if not exists public.leads (
  workspace_id     text not null,
  id               text not null,
  organization     text not null default '',
  contact_name     text,
  phone            text,
  email            text,
  segment          text not null default 'other',
  source           text not null default 'other',
  status           text not null default 'new',
  estimated_value  numeric(12,2) not null default 0,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  primary key (workspace_id, id),
  constraint leads_status_check check (status in ('new','contacted','qualified','proposal','won','lost')),
  constraint leads_segment_check check (segment in ('restaurant','beauty','health','pet','fitness','retail','services','other')),
  constraint leads_source_check check (source in ('google_maps','instagram','referral','website','event','other')),
  constraint leads_value_check check (estimated_value >= 0)
);

create index if not exists idx_leads_workspace_status
  on public.leads (workspace_id, status)
  where deleted_at is null;

create index if not exists idx_leads_workspace_updated
  on public.leads (workspace_id, updated_at desc);

create index if not exists idx_leads_workspace_deleted
  on public.leads (workspace_id, deleted_at desc)
  where deleted_at is not null;

comment on table public.leads is
  'Leads do Leak Stop CRM. Exclusão lógica por deleted_at para sincronização offline-first.';

comment on column public.leads.workspace_id is
  'Identificador do workspace definido no backend. Não armazenar senha ou segredo aqui.';

alter table public.leads enable row level security;

-- Sem policies públicas: a aplicação usa SUPABASE_SERVICE_KEY exclusivamente na Netlify Function.
-- Se migrar para Supabase Auth direto no frontend, criar policies por usuário/workspace antes.

create table if not exists public.crm_audit_log (
  id            bigserial primary key,
  workspace_id  text not null,
  event_name    text not null,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists idx_crm_audit_workspace_created
  on public.crm_audit_log (workspace_id, created_at desc);

alter table public.crm_audit_log enable row level security;
