-- My Money launch funnel. Counts and dates only; never reads anyone's encrypted contents.
-- Run in the Supabase SQL editor (or ask Claude: "run the funnel").
-- Leaves out Princess's own accounts.
with people as (
  select id, created_at, email_confirmed_at is not null as confirmed
  from auth.users
  where email not in ('addaiprincessnhyira@gmail.com', 'princessnhyiraaddai@gmail.com', 'ebantradingcompany@gmail.com')
),
ev as (select user_id, name, day from public.events),
legacy as ( -- before usage counts existed (5 Dec 2026): days with any saved row
  select user_id, (created_at at time zone 'Indian/Mauritius')::date as day from public.transactions
  union select user_id, (created_at at time zone 'Indian/Mauritius')::date from public.plans
),
per as (
  select p.id, p.created_at::date as signup_day, p.confirmed,
    exists (select 1 from public.vault v where v.user_id = p.id) as got_in,
    exists (select 1 from ev where ev.user_id = p.id and ev.name like 'code_%') as code_kept,
    (select min(day) from (select day from ev where ev.user_id = p.id and ev.name = 'entry' union select day from legacy l where l.user_id = p.id) x) as first_entry,
    exists (select 1 from ev where ev.user_id = p.id and ev.name in ('plan', 'limit')) or exists (select 1 from public.plans pl where pl.user_id = p.id) as used_plans,
    (select count(distinct day) from (select day from ev where ev.user_id = p.id union select day from legacy l where l.user_id = p.id) x) as active_days,
    exists (select 1 from (select day from ev where ev.user_id = p.id union select day from legacy l where l.user_id = p.id) x where x.day between p.created_at::date + 1 and p.created_at::date + 2) as back_day2,
    exists (select 1 from (select day from ev where ev.user_id = p.id union select day from legacy l where l.user_id = p.id) x where x.day between p.created_at::date + 6 and p.created_at::date + 8) as back_day7,
    exists (select 1 from ev where ev.user_id = p.id and ev.name = 'open_installed') as installed
  from people p
)
select
  count(*) as signed_up,
  count(*) filter (where confirmed) as confirmed_email,
  count(*) filter (where got_in) as got_in,
  count(*) filter (where code_kept) as kept_code_since_5_dec,
  count(*) filter (where first_entry is not null) as first_entry,
  count(*) filter (where back_day2) as back_day_2,
  count(*) filter (where back_day7) as back_day_7,
  count(*) filter (where used_plans) as used_plans,
  count(*) filter (where installed) as installed_app
from per;
