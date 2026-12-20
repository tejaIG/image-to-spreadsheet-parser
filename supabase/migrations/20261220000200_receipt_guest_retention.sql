-- Clean up expired quota counters and anonymous identities belonging to ReceiptSheet.
-- A new guest is created automatically if an inactive installation scans again.
create extension if not exists pg_cron;
select cron.schedule(
  'receiptsheet-expired-quota',
  '15 * * * *',
  $$delete from receiptsheet_private.scan_quota where expires_at <= now()$$
);
select cron.schedule(
  'receiptsheet-inactive-guests',
  '25 3 * * *',
  $$delete from auth.users as guest
    where guest.is_anonymous is true
      and guest.raw_user_meta_data ->> 'receiptsheet_guest' = 'true'
      and coalesce(guest.last_sign_in_at, guest.created_at) < now() - interval '90 days'
      and not exists (
        select 1 from auth.sessions as session
        where session.user_id = guest.id
          and greatest(session.updated_at, session.created_at) >= now() - interval '90 days'
      )$$
);
