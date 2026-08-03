-- Durable per-authenticated-user protection for the shared OpenRouter key.
-- Anonymous identities can still be recreated, so provider spend/rate caps
-- remain an additional production safeguard.
create table if not exists public.refind_ai_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint in ('analyze', 'suggest-collections')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (user_id, endpoint, window_started_at)
);

create index if not exists refind_ai_rate_limits_window_idx
  on public.refind_ai_rate_limits (window_started_at);

alter table public.refind_ai_rate_limits enable row level security;
revoke all on table public.refind_ai_rate_limits from public, anon, authenticated;

create or replace function public.consume_refind_ai_quota(
  p_user_id uuid,
  p_endpoint text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer;
  v_window timestamptz := date_trunc('hour', statement_timestamp());
  v_count integer;
begin
  if p_user_id is null then
    return false;
  end if;

  v_limit := case p_endpoint
    when 'analyze' then 30
    when 'suggest-collections' then 12
    else null
  end;
  if v_limit is null then
    return false;
  end if;

  insert into public.refind_ai_rate_limits (
    user_id, endpoint, window_started_at, request_count, updated_at
  ) values (
    p_user_id, p_endpoint, v_window, 1, statement_timestamp()
  )
  on conflict (user_id, endpoint, window_started_at)
  do update set
    request_count = public.refind_ai_rate_limits.request_count + 1,
    updated_at = statement_timestamp()
  where public.refind_ai_rate_limits.request_count < v_limit
  returning request_count into v_count;

  delete from public.refind_ai_rate_limits
  where window_started_at < v_window - interval '24 hours';

  return v_count is not null and v_count <= v_limit;
end;
$$;

revoke all on function public.consume_refind_ai_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_refind_ai_quota(uuid, text) to service_role;
