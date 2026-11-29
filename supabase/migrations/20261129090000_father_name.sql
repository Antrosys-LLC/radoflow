-- ============================================================================
-- Father's name
--
-- Optional, typed on the new-joiner form. Pakistani names repeat often enough
-- that the father's name is what tells two people with the same name apart.
-- ============================================================================

alter table public.profiles add column if not exists father_name text;

comment on column public.profiles.father_name is
  'Father''s name, optional. Entered on the add-user form.';
