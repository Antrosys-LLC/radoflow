-- ============================================================================
-- Paid days off
--
-- A day off earns nothing for most of the factory: the salary is a daily rate
-- and a Sunday is never a working day. Some people are given their off day by
-- the company as a paid day — M Nadeem's Sundays, somebody's Saturday. The
-- office's decision, 2026-12-10: for a person marked `paid_off_days`, every
-- date their working calendar calls `off` earns one day's duty salary. No
-- overtime, and no more for working it: a worked paid day off pays the same
-- one day as one spent at home.
--
-- Which dates are off comes from `effective_day_type()` — person, then
-- department, then factory day, then the weekly pattern — so a Saturday given
-- off to one person is as much an off day as the factory's Sunday. An off day
-- nobody worked has no attendance row, which is why the pay run asks
-- `off_dates()` rather than reading attendance alone.
-- ============================================================================

alter table public.profiles
  add column if not exists paid_off_days boolean not null default false;

comment on column public.profiles.paid_off_days is
  'Every off day in this person''s working calendar is paid as one day of duty salary, worked or not, with no overtime.';

/**
 * The dates from `p_from` to `p_to` that are off for each person, by the same
 * rule as `effective_day_type()`.
 */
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
