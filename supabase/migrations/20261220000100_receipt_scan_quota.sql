-- A project-wide budget and a per-anonymous-user budget, shared across edge isolates.
-- Only short-lived pseudonymous counters are stored. No receipt data or images.
create schema if not exists receiptsheet_private;
revoke all on schema receiptsheet_private from public, anon, authenticated;

create table if not exists receiptsheet_private.scan_quota (
  bucket text primary key,
  expires_at timestamptz not null,
  used integer not null check (used > 0)
);
alter table receiptsheet_private.scan_quota enable row level security;
revoke all on receiptsheet_private.scan_quota from public, anon, authenticated;

create or replace function public.reserve_receipt_scan(
  subject_hash text, per_subject_hour integer, project_day integer
)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  now_at timestamptz := clock_timestamp();
  hour_end timestamptz := date_trunc('hour', now_at) + interval '1 hour';
  day_end timestamptz := date_trunc('day', now_at, 'UTC') + interval '1 day';
  subject_bucket text := 'subject:' || subject_hash || ':' || extract(epoch from hour_end)::bigint;
  global_bucket text := 'global:' || extract(epoch from day_end)::bigint;
  subject_used integer;
  global_used integer;
begin
  if subject_hash !~ '^[0-9a-f]{64}$' or per_subject_hour < 1 or project_day < 1 then
    raise exception 'invalid quota configuration';
  end if;

  -- Serialize the short reservation transaction across all function instances.
  perform pg_advisory_xact_lock(1830719, 1);
  delete from receiptsheet_private.scan_quota where expires_at <= now_at;
  select used into global_used from receiptsheet_private.scan_quota where bucket = global_bucket;
  select used into subject_used from receiptsheet_private.scan_quota where bucket = subject_bucket;

  if coalesce(global_used, 0) >= project_day then
    return greatest(1, ceil(extract(epoch from day_end - now_at))::integer);
  end if;
  if coalesce(subject_used, 0) >= per_subject_hour then
    return greatest(1, ceil(extract(epoch from hour_end - now_at))::integer);
  end if;

  insert into receiptsheet_private.scan_quota (bucket, expires_at, used)
  values (global_bucket, day_end, 1), (subject_bucket, hour_end, 1)
  on conflict (bucket) do update set used = receiptsheet_private.scan_quota.used + 1;
  return 0;
end;
$$;
revoke all on function public.reserve_receipt_scan(text, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_receipt_scan(text, integer, integer) to service_role;
