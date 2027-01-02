-- Accounts, admin access and activity tracking.
--
-- Tables live in the "carnomics" schema, which the web API does not expose. The site reaches them
-- only through the functions in "public" at the end of this file, and each one checks the caller.
--
-- The layout is a snowflake schema in third normal form:
--   activity_events (fact) -> visits -> people -> users / admins
--                          -> event_types, pages
--                          -> cars -> models -> makes, and cars -> categories
--                          -> event_attributes -> attribute_values -> attribute_types

create schema carnomics;
revoke all on schema carnomics from public;

-- People ---------------------------------------------------------------------------------------

create table carnomics.people (
  person_id bigint generated always as identity primary key,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  email text not null unique check (email = lower(email) and email like '%_@_%' and length(email) <= 254),
  first_name text not null check (first_name = btrim(first_name) and length(first_name) between 1 and 80),
  last_name text not null check (last_name = btrim(last_name) and length(last_name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table carnomics.account_statuses (
  status_code text primary key,
  label text not null unique
);
insert into carnomics.account_statuses values ('active', 'Active'), ('suspended', 'Suspended');

create table carnomics.users (
  person_id bigint primary key references carnomics.people on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  status_code text not null default 'active' references carnomics.account_statuses,
  joined_at timestamptz not null default now()
);

create table carnomics.admin_roles (
  role_code text primary key,
  label text not null unique
);
insert into carnomics.admin_roles values ('main_admin', 'Main admin'), ('sub_admin', 'Sub admin');

create table carnomics.admins (
  person_id bigint primary key references carnomics.people on delete cascade,
  role_code text not null references carnomics.admin_roles,
  status_code text not null default 'active' references carnomics.account_statuses,
  created_by bigint references carnomics.admins on delete set null,
  created_at timestamptz not null default now()
);

create table carnomics.permissions (
  permission_code text primary key,
  label text not null unique,
  position smallint not null unique
);
insert into carnomics.permissions values
  ('view_users', 'See users', 1),
  ('manage_users', 'See, suspend and delete users', 2),
  ('view_activity', 'See user activity', 3),
  ('export_activity', 'Export activity to CSV', 4);

-- Main admins can do everything, so only sub admins have rows here.
create table carnomics.admin_permissions (
  person_id bigint references carnomics.admins on delete cascade,
  permission_code text references carnomics.permissions,
  primary key (person_id, permission_code)
);

-- Activity -------------------------------------------------------------------------------------

create table carnomics.device_types (
  device_code text primary key,
  label text not null unique
);
insert into carnomics.device_types values ('mobile', 'Phone'), ('tablet', 'Tablet'), ('desktop', 'Computer');

create table carnomics.visits (
  visit_id uuid primary key,
  person_id bigint not null references carnomics.users on delete cascade,
  device_code text not null references carnomics.device_types,
  started_at timestamptz not null default now()
);
create index on carnomics.visits (person_id);

create table carnomics.event_types (
  event_code text primary key,
  label text not null unique
);
insert into carnomics.event_types values
  ('sign_up', 'Signed up'), ('log_in', 'Logged in'), ('log_out', 'Logged out'),
  ('page_view', 'Opened a page'), ('click', 'Clicked'), ('car_click', 'Clicked a car'),
  ('car_view', 'Viewed a car'), ('filter', 'Changed a filter'), ('sort', 'Sorted'),
  ('compare_add', 'Added to comparison'), ('compare_remove', 'Removed from comparison');

create table carnomics.pages (
  page_id bigint generated always as identity primary key,
  path text not null unique check (length(path) between 1 and 200)
);

create table carnomics.makes (
  make_id bigint generated always as identity primary key,
  name text not null unique check (length(name) between 1 and 80)
);

create table carnomics.models (
  model_id bigint generated always as identity primary key,
  make_id bigint not null references carnomics.makes,
  name text not null check (length(name) between 1 and 120),
  unique (make_id, name)
);

create table carnomics.categories (
  category_id bigint generated always as identity primary key,
  name text not null unique check (length(name) between 1 and 80)
);

create table carnomics.cars (
  car_id bigint generated always as identity primary key,
  source_ref text not null check (length(source_ref) between 1 and 120), -- deal id or vehicle id
  model_id bigint not null references carnomics.models,
  category_id bigint references carnomics.categories,
  year smallint not null check (year between 1980 and 2100),
  trim_name text not null default '' check (length(trim_name) <= 200),
  unique nulls not distinct (source_ref, model_id, category_id, year, trim_name)
);

create table carnomics.activity_events (
  event_id bigint generated always as identity primary key,
  visit_id uuid not null references carnomics.visits on delete cascade,
  event_code text not null references carnomics.event_types,
  page_id bigint not null references carnomics.pages,
  car_id bigint references carnomics.cars,
  car_price numeric(12, 2) check (car_price >= 0), -- the price shown at that moment
  occurred_at timestamptz not null default now()
);
create index on carnomics.activity_events (visit_id);
create index on carnomics.activity_events (occurred_at);

create table carnomics.attribute_types (
  attribute_code text primary key,
  label text not null unique,
  position smallint not null unique
);
insert into carnomics.attribute_types values
  ('category', 'Category', 1), ('budget', 'Budget', 2), ('make', 'Make', 3), ('year', 'Year', 4),
  ('search', 'Search', 5), ('fuel', 'Fuel', 6), ('province', 'Province', 7), ('offer_type', 'Offer type', 8),
  ('km_per_year', 'Km per year', 9), ('lease_months', 'Lease months', 10), ('finance_months', 'Finance months', 11),
  ('sort', 'Sort by', 12), ('order', 'Sort order', 13), ('changed', 'Changed', 14), ('clicked', 'Clicked on', 15);

create table carnomics.attribute_values (
  attribute_value_id bigint generated always as identity primary key,
  attribute_code text not null references carnomics.attribute_types,
  value text not null check (length(value) between 1 and 120),
  unique (attribute_code, value)
);

-- The choices that were active when the event happened, one row per choice.
create table carnomics.event_attributes (
  event_id bigint references carnomics.activity_events on delete cascade,
  attribute_value_id bigint references carnomics.attribute_values,
  primary key (event_id, attribute_value_id)
);

-- No policies: the API roles can never read these tables directly, even if the schema is exposed.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'carnomics' loop
    execute format('alter table carnomics.%I enable row level security', t);
  end loop;
end $$;

-- Internal helpers -----------------------------------------------------------------------------

-- The verified email of the caller. Only sessions opened with an emailed code count, so a password
-- set on an address before its owner verified it can never be used to get in.
create function carnomics.verified_email() returns text
language sql stable set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and exists (
      select 1 from jsonb_array_elements(auth.jwt() -> 'amr') a where a ->> 'method' in ('otp', 'magiclink')
    );
$$;

create function carnomics.current_person() returns bigint
language sql stable set search_path = '' as $$
  select person_id from carnomics.people
  where auth_user_id = auth.uid() and carnomics.verified_email() is not null;
$$;

-- Connects someone who already has a record, such as an invited sub admin, to their sign-in.
create function carnomics.link_person() returns bigint
language plpgsql set search_path = '' as $$
declare me bigint := carnomics.current_person();
begin
  if me is null then
    update carnomics.people set auth_user_id = auth.uid()
    where email = carnomics.verified_email() and auth_user_id is null
    returning person_id into me;
  end if;
  return me;
end $$;

create function carnomics.active_admin_role() returns text
language sql stable set search_path = '' as $$
  select role_code from carnomics.admins
  where person_id = carnomics.current_person() and status_code = 'active';
$$;

create function carnomics.can(permission text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(carnomics.active_admin_role() = 'main_admin' or (
    carnomics.active_admin_role() = 'sub_admin' and exists (
      select 1 from carnomics.admin_permissions
      where person_id = carnomics.current_person() and (permission_code = permission
        or (permission = 'view_users' and permission_code = 'manage_users')) -- managing users includes seeing them
    )), false);
$$;

create function carnomics.require_permission(permission text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not carnomics.can(permission) then
    raise exception 'You do not have access to this.' using errcode = '42501';
  end if;
end $$;

create function carnomics.require_main_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if carnomics.active_admin_role() is distinct from 'main_admin' then
    raise exception 'Only the main admin can do this.' using errcode = '42501';
  end if;
end $$;

-- Dates are whole days in Toronto, both ends included.
create function carnomics.activity_rows(from_date date, to_date date, person bigint, before_event bigint, row_limit int)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.event_id desc), '[]'::jsonb) from (
    select e.event_id,
      to_char(e.occurred_at at time zone 'America/Toronto', 'YYYY-MM-DD HH24:MI:SS') as occurred_at,
      p.person_id, p.first_name, p.last_name, p.email, u.phone,
      t.label as event, g.path as page, d.label as device, e.visit_id,
      c.year as car_year, mk.name as car_make, m.name as car_model, c.trim_name as car_trim,
      k.name as car_category, e.car_price,
      (select coalesce(jsonb_object_agg(v.attribute_code, v.value), '{}'::jsonb)
         from carnomics.event_attributes ea join carnomics.attribute_values v using (attribute_value_id)
        where ea.event_id = e.event_id) as attributes
    from carnomics.activity_events e
    join carnomics.visits s using (visit_id)
    join carnomics.users u using (person_id)
    join carnomics.people p using (person_id)
    join carnomics.event_types t using (event_code)
    join carnomics.pages g using (page_id)
    join carnomics.device_types d using (device_code)
    left join carnomics.cars c using (car_id)
    left join carnomics.models m using (model_id)
    left join carnomics.makes mk using (make_id)
    left join carnomics.categories k on k.category_id = c.category_id
    where e.occurred_at >= from_date::timestamp at time zone 'America/Toronto'
      and e.occurred_at < (to_date + 1)::timestamp at time zone 'America/Toronto'
      and (person is null or p.person_id = person)
      and (before_event is null or e.event_id < before_event)
    order by e.event_id desc
    limit row_limit
  ) r;
$$;

-- Called by every visitor after signing in ------------------------------------------------------

create function public.get_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me bigint := carnomics.link_person();
begin
  return (
    select jsonb_build_object(
      'person_id', p.person_id, 'first_name', p.first_name, 'last_name', p.last_name, 'email', p.email,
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

create function public.complete_signup(first_name text, last_name text, phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me bigint := carnomics.link_person();
  address text := carnomics.verified_email();
begin
  if address is null then
    raise exception 'Verify your email address first.' using errcode = '42501';
  end if;
  if me is null then
    insert into carnomics.people (auth_user_id, email, first_name, last_name)
    values (auth.uid(), address, btrim(complete_signup.first_name), btrim(complete_signup.last_name))
    returning person_id into me;
  elsif not exists (select 1 from carnomics.users where person_id = me) then
    update carnomics.people p
    set first_name = btrim(complete_signup.first_name), last_name = btrim(complete_signup.last_name)
    where p.person_id = me;
  end if;
  insert into carnomics.users (person_id, phone) values (me, complete_signup.phone)
  on conflict (person_id) do nothing;
  return public.get_me();
end $$;

-- events: [{type, page, ago_ms, car: {ref, year, make, model, trim, category, price}, attributes: {code: value}}]
create function public.record_activity(visit uuid, device text, events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me bigint;
  item jsonb;
  car jsonb;
  page_key bigint;
  make_key bigint;
  model_key bigint;
  category_key bigint;
  car_key bigint;
  event_key bigint;
begin
  select person_id into me from carnomics.users
  where person_id = carnomics.current_person() and status_code = 'active';
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if jsonb_typeof(events) is distinct from 'array' or jsonb_array_length(events) > 50 then
    raise exception 'Send a list of at most 50 events.' using errcode = '22023';
  end if;
  -- Nobody clicks this fast, so it is a script filling the database.
  if (select count(*) from carnomics.activity_events e join carnomics.visits v using (visit_id)
      where v.person_id = me and e.occurred_at > now() - interval '1 minute') > 300 then
    return;
  end if;

  insert into carnomics.visits (visit_id, person_id, device_code) values (visit, me, device)
  on conflict (visit_id) do nothing;
  if not exists (select 1 from carnomics.visits where visit_id = visit and person_id = me) then
    raise exception 'This visit belongs to someone else.' using errcode = '42501';
  end if;

  for item in select * from jsonb_array_elements(events) loop
    insert into carnomics.pages (path) values (left(item ->> 'page', 200)) on conflict do nothing;
    select page_id into page_key from carnomics.pages where path = left(item ->> 'page', 200);

    car := nullif(item -> 'car', 'null'::jsonb);
    car_key := null;
    if car is not null then
      insert into carnomics.makes (name) values (car ->> 'make') on conflict do nothing;
      select make_id into make_key from carnomics.makes where name = car ->> 'make';
      insert into carnomics.models (make_id, name) values (make_key, car ->> 'model') on conflict do nothing;
      select model_id into model_key from carnomics.models where make_id = make_key and name = car ->> 'model';
      category_key := null;
      if car ->> 'category' <> '' then
        insert into carnomics.categories (name) values (car ->> 'category') on conflict do nothing;
        select category_id into category_key from carnomics.categories where name = car ->> 'category';
      end if;
      insert into carnomics.cars (source_ref, model_id, category_id, year, trim_name)
      values (car ->> 'ref', model_key, category_key, (car ->> 'year')::smallint, left(coalesce(car ->> 'trim', ''), 200))
      on conflict do nothing;
      select car_id into car_key from carnomics.cars
      where source_ref = car ->> 'ref' and model_id = model_key and category_id is not distinct from category_key
        and year = (car ->> 'year')::smallint and trim_name = left(coalesce(car ->> 'trim', ''), 200);
    end if;

    insert into carnomics.activity_events (visit_id, event_code, page_id, car_id, car_price, occurred_at)
    values (visit, item ->> 'type', page_key, car_key, (car ->> 'price')::numeric,
      now() - least(greatest(coalesce((item ->> 'ago_ms')::numeric, 0), 0), 600000) * interval '1 millisecond')
    returning event_id into event_key;

    insert into carnomics.attribute_values (attribute_code, value)
    select key, left(btrim(value), 120) from jsonb_each_text(coalesce(item -> 'attributes', '{}'::jsonb))
    where btrim(value) <> ''
    on conflict do nothing;
    insert into carnomics.event_attributes (event_id, attribute_value_id)
    select event_key, v.attribute_value_id
    from jsonb_each_text(coalesce(item -> 'attributes', '{}'::jsonb)) a
    join carnomics.attribute_values v on v.attribute_code = a.key and v.value = left(btrim(a.value), 120);
  end loop;
end $$;

-- Admin section --------------------------------------------------------------------------------

create function public.admin_list_users(search text default '', row_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare needle text := '%' || replace(replace(replace(btrim(search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform carnomics.require_permission('view_users');
  return (
    with found as (
      select p.person_id, p.first_name, p.last_name, p.email, u.phone, u.status_code as status, u.joined_at
      from carnomics.users u join carnomics.people p using (person_id)
      where concat_ws(' ', p.first_name, p.last_name, p.email, u.phone) ilike needle
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'users', (select coalesce(jsonb_agg(to_jsonb(x) order by x.person_id desc), '[]'::jsonb) from (
        select f.*, (select max(e.occurred_at) from carnomics.visits v join carnomics.activity_events e using (visit_id)
                      where v.person_id = f.person_id) as last_active_at
        from found f order by f.person_id desc limit 50 offset greatest(row_offset, 0)) x))
  );
end $$;

create function public.admin_set_user_status(person bigint, status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform carnomics.require_permission('manage_users');
  update carnomics.users set status_code = status where person_id = person;
  if not found then raise exception 'This user no longer exists.' using errcode = 'P0002'; end if;
end $$;

-- Removes the person, their sign-in and all their activity.
create function public.admin_delete_user(person bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare sign_in uuid;
begin
  perform carnomics.require_permission('manage_users');
  if exists (select 1 from carnomics.admins where person_id = person) then
    raise exception 'This person is also an admin. Remove their admin access first.' using errcode = '42501';
  end if;
  delete from carnomics.people where person_id = person returning auth_user_id into sign_in;
  if not found then raise exception 'This user no longer exists.' using errcode = 'P0002'; end if;
  delete from auth.users where id = sign_in;
end $$;

create function public.admin_activity(from_date date, to_date date, person bigint default null, before_event bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform carnomics.require_permission('view_activity');
  return carnomics.activity_rows(from_date, to_date, person, before_event, 100);
end $$;

create function public.admin_export_activity(from_date date, to_date date, person bigint default null, before_event bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform carnomics.require_permission('export_activity');
  return carnomics.activity_rows(from_date, to_date, person, before_event, 2000);
end $$;

create function public.admin_list_admins() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform carnomics.require_main_admin();
  return (
    select jsonb_agg(jsonb_build_object(
      'person_id', a.person_id, 'first_name', p.first_name, 'last_name', p.last_name, 'email', p.email,
      'role', a.role_code, 'status', a.status_code, 'has_logged_in', p.auth_user_id is not null,
      'permissions', (select coalesce(jsonb_agg(x.permission_code), '[]'::jsonb)
                        from carnomics.admin_permissions x where x.person_id = a.person_id)
    ) order by a.role_code, a.created_at)
    from carnomics.admins a join carnomics.people p using (person_id)
  );
end $$;

create function public.admin_create_sub_admin(first_name text, last_name text, email text, permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(admin_create_sub_admin.email));
  person bigint;
begin
  perform carnomics.require_main_admin();
  select person_id into person from carnomics.people p where p.email = address;
  if person is null then
    insert into carnomics.people (email, first_name, last_name)
    values (address, btrim(admin_create_sub_admin.first_name), btrim(admin_create_sub_admin.last_name))
    returning person_id into person;
  elsif exists (select 1 from carnomics.admins where person_id = person) then
    raise exception 'This email already has admin access.' using errcode = '23505';
  end if;
  insert into carnomics.admins (person_id, role_code, created_by) values (person, 'sub_admin', carnomics.current_person());
  insert into carnomics.admin_permissions (person_id, permission_code) select distinct person, unnest(permissions);
end $$;

-- The functions below only ever touch sub admins, so the main admin cannot be locked out.
create function carnomics.require_sub_admin(person bigint) returns void
language plpgsql stable set search_path = '' as $$
begin
  perform carnomics.require_main_admin();
  if not exists (select 1 from carnomics.admins where person_id = person and role_code = 'sub_admin') then
    raise exception 'This sub admin no longer exists.' using errcode = 'P0002';
  end if;
end $$;

create function public.admin_set_sub_admin_permissions(person bigint, permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform carnomics.require_sub_admin(person);
  delete from carnomics.admin_permissions where person_id = person;
  insert into carnomics.admin_permissions (person_id, permission_code) select distinct person, unnest(permissions);
end $$;

create function public.admin_set_sub_admin_status(person bigint, status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform carnomics.require_sub_admin(person);
  update carnomics.admins set status_code = status where person_id = person;
end $$;

-- Takes away admin access. Someone who is also a user keeps their user account.
create function public.admin_remove_sub_admin(person bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform carnomics.require_sub_admin(person);
  delete from carnomics.admins where person_id = person;
  delete from carnomics.people p
  where p.person_id = person and not exists (select 1 from carnomics.users u where u.person_id = person);
end $$;

-- New functions are open to everyone by default, so close them and allow signed-in callers only.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'carnomics' or (n.nspname = 'public' and p.proname in (
      'get_me', 'complete_signup', 'record_activity', 'admin_list_users', 'admin_set_user_status', 'admin_delete_user',
      'admin_activity', 'admin_export_activity', 'admin_list_admins', 'admin_create_sub_admin',
      'admin_set_sub_admin_permissions', 'admin_set_sub_admin_status', 'admin_remove_sub_admin'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^carnomics\.' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
