-- Logging in with an email address and password. An emailed code is used once at sign up, and again
-- only to reset a forgotten password.

alter table carnomics.people add column password_set_at timestamptz;

-- Whether the caller's session was opened with an emailed code, which proves they own the address.
create function carnomics.opened_with_code() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(auth.jwt() -> 'amr') a where a ->> 'method' in ('otp', 'magiclink')
  );
$$;

-- The verified email of the caller. A password counts only once it was chosen in a session opened
-- with an emailed code, so a password set on an address before its owner verified it never works.
create or replace function carnomics.verified_email() returns text
language sql stable set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and (carnomics.opened_with_code() or (
      exists (select 1 from jsonb_array_elements(auth.jwt() -> 'amr') a where a ->> 'method' = 'password')
      and exists (select 1 from carnomics.people p where p.auth_user_id = u.id and p.password_set_at is not null)
    ));
$$;

-- The site calls this right after it saves a new password.
create function public.password_saved() returns void
language plpgsql security definer set search_path = '' as $$
declare me bigint := carnomics.link_person();
begin
  if me is null or not carnomics.opened_with_code() then
    raise exception 'Verify your email address first.' using errcode = '42501';
  end if;
  update carnomics.people set password_set_at = now() where person_id = me;
end $$;

create or replace function public.get_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me bigint := carnomics.link_person();
begin
  return (
    select jsonb_build_object(
      'person_id', p.person_id, 'first_name', p.first_name, 'last_name', p.last_name, 'email', p.email,
      'has_password', p.password_set_at is not null,
      'user_status', u.status_code,
      'admin', case when a.status_code = 'active' then jsonb_build_object(
        'role', a.role_code,
        'permissions', (select coalesce(jsonb_agg(x.permission_code order by x.position), '[]'::jsonb)
                          from carnomics.permissions x where carnomics.can(x.permission_code))) end)
    from carnomics.people p
    left join carnomics.users u using (person_id)
    left join carnomics.admins a using (person_id)
    where p.person_id = me
  );
end $$;

revoke all on function carnomics.opened_with_code() from public, anon, authenticated;
revoke all on function public.password_saved() from public, anon, authenticated;
grant execute on function public.password_saved() to authenticated;
