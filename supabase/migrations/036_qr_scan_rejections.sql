-- Successful scans already live in attendance_logs. Store only rejected attempts going forward.
begin;
create table if not exists public.qr_scan_rejections (
  id text primary key check (length(id) = 64),
  outcome text not null check (outcome in ('invalid', 'expired')),
  scanned_at timestamptz not null default now()
);
create index if not exists qr_scan_rejections_scanned_at on public.qr_scan_rejections(scanned_at);
alter table public.qr_scan_rejections enable row level security;
revoke all on public.qr_scan_rejections from public, anon, authenticated;
grant select, insert on public.qr_scan_rejections to service_role;

-- A retransmission of an accepted request can arrive after its signed pass has expired.
-- The identifiers are used only to check attendance. The journal retains the opaque hash.
create or replace function public.record_fitpulse_qr_rejection(
  p_id text, p_device_id text, p_request_id text, p_outcome text
) returns void
language sql security invoker set search_path = ''
as $$
  insert into public.qr_scan_rejections (id, outcome)
  select p_id, p_outcome
  where not exists (
    select 1 from public.attendance_logs
    where device_id = p_device_id and request_id = p_request_id
  )
  on conflict (id) do nothing;
$$;
revoke all on function public.record_fitpulse_qr_rejection(text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_fitpulse_qr_rejection(text,text,text,text) to service_role;
commit;
notify pgrst, 'reload schema';
