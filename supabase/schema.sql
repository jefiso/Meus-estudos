-- Rode este arquivo inteiro no Supabase: SQL Editor → New query → colar → Run.

-- Progresso de cada usuário (um registro por pessoa, com tudo em JSON).
create table if not exists public.progresso (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

alter table public.progresso enable row level security;

drop policy if exists "ver o proprio progresso" on public.progresso;
create policy "ver o proprio progresso" on public.progresso
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "criar o proprio progresso" on public.progresso;
create policy "criar o proprio progresso" on public.progresso
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "atualizar o proprio progresso" on public.progresso;
create policy "atualizar o proprio progresso" on public.progresso
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Registro de cada avaliação feita pela IA (usado para o limite por hora e por dia).
-- Não existe regra de apagar nem de editar: o registro não pode ser burlado pelo navegador.
create table if not exists public.avaliacoes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  topico_id text not null,
  criado_em timestamptz not null default now()
);

create index if not exists avaliacoes_user_data on public.avaliacoes (user_id, criado_em desc);

alter table public.avaliacoes enable row level security;

drop policy if exists "ver as proprias avaliacoes" on public.avaliacoes;
create policy "ver as proprias avaliacoes" on public.avaliacoes
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "registrar as proprias avaliacoes" on public.avaliacoes;
create policy "registrar as proprias avaliacoes" on public.avaliacoes
  for insert to authenticated with check ((select auth.uid()) = user_id);
