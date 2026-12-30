-- ============================================================================
-- Shared rate-limit buckets (multi-instance rate limiting)
-- Version: 16.0.0
--
-- Auth and competitor lookup limits used in-process Maps. That is correct for
-- a single process, but each extra instance gets its own allowance, so the
-- effective limit multiplies with the instance count and a restart forgets
-- every active bucket. This migration adds one bounded table plus an atomic
-- consume RPC. The backend calls it with a hashed bucket key; the table stores
-- no raw client address.
--
-- The upsert locks one bucket row and resets or increments its fixed window in
-- the same statement, so concurrent requests on different instances share one
-- decision. A small delete in the same call reclaims expired buckets; the
-- table stays bounded without a separate scheduled job.
-- ============================================================================

create table if not exists public.wingman_rate_limit_buckets (
  bucket_key   text primary key,
  window_start timestamptz not null default now(),
  count        integer not null default 0,
  updated_at   timestamptz not null default now()
);

create index if not exists idx_wingman_rate_limit_window_start
  on public.wingman_rate_limit_buckets (window_start);

alter table public.wingman_rate_limit_buckets enable row level security;
drop policy if exists service_role_all on public.wingman_rate_limit_buckets;
create policy service_role_all on public.wingman_rate_limit_buckets
  for all to service_role using (true) with check (true);

create or replace function public.wingman_consume_rate_limit(
  p_key text,
  p_window_ms bigint,
  p_max bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_now          timestamptz := clock_timestamp();
  v_cutoff       timestamptz;
  v_window_start timestamptz;
  v_count        integer;
begin
  if p_key is null or btrim(p_key) = '' or length(p_key) > 200 then
    raise exception 'wingman_consume_rate_limit requires a non-empty p_key up to 200 characters';
  end if;
  if p_window_ms is null or p_window_ms < 1000 or p_window_ms > 86400000 then
    raise exception 'wingman_consume_rate_limit p_window_ms must be between 1000 and 86400000';
  end if;
  if p_max is null or p_max < 1 or p_max > 1000000 then
    raise exception 'wingman_consume_rate_limit p_max must be between 1 and 1000000';
  end if;

  v_cutoff := v_now - (p_window_ms * interval '1 millisecond');

  -- Opportunistic bounded cleanup: keep the table from growing forever
  -- without adding a separate cron dependency for one small table.
  delete from public.wingman_rate_limit_buckets
   where ctid in (
     select ctid
       from public.wingman_rate_limit_buckets
      where window_start < v_cutoff
      order by window_start asc
      limit 50
   );

  insert into public.wingman_rate_limit_buckets (bucket_key, window_start, count, updated_at)
  values (p_key, v_now, 1, v_now)
  on conflict (bucket_key) do update
    set count = case
          when public.wingman_rate_limit_buckets.window_start <= v_cutoff then 1
          else public.wingman_rate_limit_buckets.count + 1
        end,
        window_start = case
          when public.wingman_rate_limit_buckets.window_start <= v_cutoff then v_now
          else public.wingman_rate_limit_buckets.window_start
        end,
        updated_at = v_now
  returning window_start, count into v_window_start, v_count;

  return jsonb_build_object(
    'ok', v_count <= p_max,
    'remaining', greatest(0, p_max - v_count),
    'retry_after_ms', case
      when v_count > p_max then greatest(0, ceil(extract(epoch from ((v_window_start + (p_window_ms * interval '1 millisecond')) - v_now)) * 1000))::bigint
      else 0
    end
  );
end;
$$;

revoke execute on function public.wingman_consume_rate_limit(text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.wingman_consume_rate_limit(text, bigint, bigint) to service_role;
