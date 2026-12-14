-- API de gestão (Fase 3): Idempotency-Key das rotas de escrita.
--
-- O portal do natcorp-sistema reenvia uma escrita quando a resposta não chega
-- (timeout, queda de rede). Sem isto, um POST /chatbots repetido criaria dois
-- chatbots. Com a mesma chave, a API devolve o status e o corpo da primeira vez
-- (24 h); a mesma chave com corpo diferente é recusada (422 idempotency_conflict).
-- Contrato: docs/api-gestao-natcorp-sistema.md, seção 4.
--
-- Só o servidor (service role) lê e grava: RLS ligado e NENHUMA policy, então
-- anon e authenticated não enxergam nada. Idempotente e re-rodável (não há
-- ledger de migrations).

create table if not exists public.api_idempotency (
  api_key_id uuid not null references public.api_keys (id) on delete cascade,
  idem_key text not null check (length(idem_key) between 1 and 200),
  method text not null,
  path text not null,
  body_hash text not null,
  status int not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (api_key_id, idem_key)
);

create index if not exists api_idempotency_created_at_idx on public.api_idempotency (created_at);

alter table public.api_idempotency enable row level security;

-- `revoke` de anon/authenticated: o grant padrão do Supabase dá acesso às roles,
-- e é a RLS sem policy que fecha a porta. O revoke é a segunda trava.
revoke all on public.api_idempotency from anon, authenticated;

comment on table public.api_idempotency is
  'Respostas de escrita da API de gestão por (chave sk_, Idempotency-Key), válidas por 24 h. Só service role.';

-- REVERTER: drop table if exists public.api_idempotency;
