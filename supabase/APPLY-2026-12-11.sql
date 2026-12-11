-- Run this once in the Supabase SQL editor. Safe to run again.
-- ---------------------------------------------------------------------------
-- Self-service leave, from My Record.
--
-- Anyone could already file their own leave request (leave_insert_self). The
-- update policy, though, let the person a request belongs to update it in any
-- way at all — including setting it to approved. Nothing read leave requests
-- until now, so it never mattered; with My Record filing them it does.
--
-- Split in two: the person may withdraw their own request while it waits, and
-- nothing else; deciding stays with whoever holds the leave approval
-- permissions.
--
-- And a starting set of leave types, only if the factory has none, because a
-- request cannot be filed without one. Quotas start at zero for the office to
-- set: how many days of each a year is the office's decision, not this file's.
-- ---------------------------------------------------------------------------

drop policy if exists leave_decide on public.leave_requests;
drop policy if exists leave_withdraw_self on public.leave_requests;

create policy leave_withdraw_self on public.leave_requests
  for update to authenticated
  using (profile_id = auth.uid() and status = 'pending')
  with check (
    profile_id = auth.uid()
    and status in ('pending', 'cancelled')
    and decided_by is null
  );

create policy leave_decide on public.leave_requests
  for update to authenticated
  using (
    app.can('leave.approve.all')
    or (app.can('leave.approve') and app.manages(auth.uid(), profile_id))
  )
  with check (
    app.can('leave.approve.all')
    or (app.can('leave.approve') and app.manages(auth.uid(), profile_id))
  );

insert into public.leave_types (site_id, code, name, is_paid, annual_quota)
select null, v.code, v.name, v.is_paid, 0
  from (values
    ('CASUAL', 'Casual leave', true),
    ('SICK',   'Sick leave',   true),
    ('UNPAID', 'Unpaid leave', false)
  ) as v (code, name, is_paid)
 where not exists (select 1 from public.leave_types);

notify pgrst, 'reload schema';

-- Check: three leave types, and the two update policies.
select code, name, is_paid from public.leave_types;
select policyname from pg_policies where tablename = 'leave_requests' order by 1;
