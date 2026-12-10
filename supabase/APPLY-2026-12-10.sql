-- ============================================================================
-- PAID DAYS OFF — paste this whole file into the Supabase SQL editor.
--
--   Supabase dashboard -> SQL Editor -> New query -> paste -> Run
--
-- The exact content of supabase/migrations/20261210090000_paid_days_off.sql.
-- Every statement is guarded, so running it twice is harmless. Nobody's pay
-- changes when it runs: everyone starts with "Paid days off" unticked.
--
-- Until it runs, the pay run, the users screen and the attendance logs fail
-- with "column profiles.paid_off_days does not exist".
-- ============================================================================

alter table public.profiles
  add column if not exists paid_off_days boolean not null default false;

comment on column public.profiles.paid_off_days is
  'Every off day in this person''s working calendar is paid as at least one day of duty salary: one day at home, the ordinary off-day double when worked.';

create or replace function public.off_dates(p_profiles uuid[], p_from date, p_to date)
returns table (profile_id uuid, day date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, d::date
    from unnest(p_profiles) as p(id)
    cross join generate_series(p_from, p_to, interval '1 day') as d
   where public.effective_day_type(p.id, d::date) = 'off';
$$;

revoke all on function public.off_dates(uuid[], date, date) from public;
grant execute on function public.off_dates(uuid[], date, date) to authenticated, service_role;

-- Let the API see the new column and function straight away.
notify pgrst, 'reload schema';

-- Should return one row: paid_off_days | boolean.
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name = 'profiles' and column_name = 'paid_off_days';
