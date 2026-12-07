-- Тайный Санта: закрытая схема santa + функции public.santa_* для серверной части.
-- Схема не открыта API и недоступна anon/authenticated; функции вызывает только service_role.

create schema if not exists santa;
revoke all on schema santa from public, anon, authenticated;

create table santa.participants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  wish text,
  no_gift text,
  code_hash text not null,
  taken_by uuid unique references santa.participants(id) on delete set null,
  drawn_at timestamptz,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table santa.settings (
  id int primary key check (id = 1),
  deadline timestamptz
);
insert into santa.settings (id, deadline) values (1, null);

create table santa.submit_log (
  id bigserial primary key,
  ip_hash text not null,
  at timestamptz not null default now()
);
create index submit_log_ip_at on santa.submit_log (ip_hash, at);

alter table santa.participants enable row level security;
alter table santa.settings enable row level security;
alter table santa.submit_log enable row level security;
revoke all on all tables in schema santa from public, anon, authenticated;
revoke all on all sequences in schema santa from public, anon, authenticated;

-- ---------- состояние ----------
create or replace function public.santa_state()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deadline timestamptz;
  v_total int;
  v_remaining int;
  v_started bool;
  v_phase text;
begin
  select deadline into v_deadline from santa.settings where id = 1;
  select count(*), count(*) filter (where taken_by is null), bool_or(taken_by is not null)
    into v_total, v_remaining, v_started
    from santa.participants;
  if v_deadline is null or now() < v_deadline then
    v_phase := 'collecting';
  elsif v_total < 2 then
    v_phase := 'too_few';
  elsif v_remaining > 0 then
    v_phase := 'drawing';
  else
    v_phase := 'finished';
  end if;
  return jsonb_build_object('ok', true, 'phase', v_phase, 'deadline', v_deadline, 'total', v_total,
    'remaining', v_remaining, 'drawing_started', coalesce(v_started, false));
end $$;

-- ---------- записка ----------
create or replace function public.santa_submit(p_name text, p_name_key text, p_wish text, p_no_gift text,
  p_code_hash text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deadline timestamptz;
begin
  if p_name is null or char_length(p_name) < 3 or char_length(p_name) > 32
     or p_name_key is null or char_length(p_name_key) < 3 or char_length(p_name_key) > 32
     or char_length(coalesce(p_wish, '')) > 300 or char_length(coalesce(p_no_gift, '')) > 300
     or coalesce(p_code_hash, '') = '' or coalesce(p_ip_hash, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  perform pg_advisory_xact_lock(hashtext('santa_bag'));
  select deadline into v_deadline from santa.settings where id = 1;
  if (v_deadline is not null and now() >= v_deadline)
     or exists (select 1 from santa.participants where taken_by is not null) then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  if (select count(*) from santa.submit_log where ip_hash = p_ip_hash and at > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  if exists (select 1 from santa.participants where name_key = p_name_key) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;

  insert into santa.participants (name, name_key, wish, no_gift, code_hash)
    values (p_name, p_name_key, nullif(p_wish, ''), nullif(p_no_gift, ''), p_code_hash);
  insert into santa.submit_log (ip_hash) values (p_ip_hash);
  delete from santa.submit_log where at < now() - interval '1 day';
  return jsonb_build_object('ok', true);
end $$;

-- ---------- вытягивание ----------
create or replace function public.santa_draw(p_name_key text, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me santa.participants;
  t santa.participants;
  e santa.participants;
  v_deadline timestamptz;
  v_total int;
  v_others int;
  v_pick uuid;
begin
  perform pg_advisory_xact_lock(hashtext('santa_bag'));

  select * into me from santa.participants where name_key = p_name_key;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_credentials');
  end if;
  if me.locked_until is not null and me.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'until', me.locked_until);
  end if;
  if me.code_hash <> coalesce(p_code_hash, '') then
    if me.failed_attempts + 1 >= 5 then
      update santa.participants set failed_attempts = 0, locked_until = now() + interval '10 minutes' where id = me.id;
    else
      update santa.participants set failed_attempts = failed_attempts + 1 where id = me.id;
    end if;
    return jsonb_build_object('ok', false, 'error', 'bad_credentials');
  end if;
  if me.failed_attempts <> 0 or me.locked_until is not null then
    update santa.participants set failed_attempts = 0, locked_until = null where id = me.id;
  end if;

  select deadline into v_deadline from santa.settings where id = 1;
  if v_deadline is null or now() < v_deadline then
    return jsonb_build_object('ok', false, 'error', 'not_open');
  end if;
  select count(*) into v_total from santa.participants;
  if v_total < 2 then
    return jsonb_build_object('ok', false, 'error', 'too_few');
  end if;

  select * into t from santa.participants where taken_by = me.id;
  if found then
    return jsonb_build_object('ok', true, 'again', true,
      'target', jsonb_build_object('name', t.name, 'wish', t.wish, 'no_gift', t.no_gift));
  end if;

  -- остальные, кто ещё не тянул
  select count(*) into v_others
    from santa.participants p
   where p.id <> me.id
     and not exists (select 1 from santa.participants x where x.taken_by = p.id);

  if v_others = 1 then
    select p.* into e
      from santa.participants p
     where p.id <> me.id
       and not exists (select 1 from santa.participants x where x.taken_by = p.id);
    if e.taken_by is null then
      v_pick := e.id; -- последнему должна остаться чужая записка
    end if;
  end if;

  if v_pick is null then
    select id into v_pick from santa.participants
     where taken_by is null and id <> me.id
     order by random() limit 1;
  end if;
  if v_pick is null then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  update santa.participants set taken_by = me.id, drawn_at = now() where id = v_pick
    returning * into t;
  return jsonb_build_object('ok', true, 'again', false,
    'target', jsonb_build_object('name', t.name, 'wish', t.wish, 'no_gift', t.no_gift));
end $$;

-- ---------- админка ----------
create or replace function public.santa_admin_list()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'state', public.santa_state(), 'items', coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'wish', p.wish, 'no_gift', p.no_gift, 'created_at', p.created_at,
    'has_drawn', exists (select 1 from santa.participants x where x.taken_by = p.id),
    'note_taken', p.taken_by is not null,
    'locked_until', case when p.locked_until > now() then p.locked_until end
  ) order by p.created_at), '[]'::jsonb))
  from santa.participants p;
$$;

create or replace function public.santa_admin_pairs()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'pairs', coalesce(jsonb_agg(jsonb_build_object(
    'santa', s.name, 'target', t.name) order by s.name), '[]'::jsonb))
  from santa.participants t
  join santa.participants s on s.id = t.taken_by;
$$;

create or replace function public.santa_admin_set_deadline(p_deadline timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('santa_bag'));
  if exists (select 1 from santa.participants where taken_by is not null) then
    return jsonb_build_object('ok', false, 'error', 'drawing_started');
  end if;
  update santa.settings set deadline = p_deadline where id = 1;
  return jsonb_build_object('ok', true, 'deadline', p_deadline);
end $$;

create or replace function public.santa_admin_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('santa_bag'));
  if exists (select 1 from santa.participants where taken_by is not null) then
    return jsonb_build_object('ok', false, 'error', 'drawing_started');
  end if;
  delete from santa.participants where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.santa_admin_reset_code(p_id uuid, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_code_hash, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  update santa.participants set code_hash = p_code_hash, failed_attempts = 0, locked_until = null where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- права ----------
do $$
declare f text;
begin
  foreach f in array array[
    'public.santa_state()',
    'public.santa_submit(text,text,text,text,text,text)',
    'public.santa_draw(text,text)',
    'public.santa_admin_list()',
    'public.santa_admin_pairs()',
    'public.santa_admin_set_deadline(timestamptz)',
    'public.santa_admin_delete(uuid)',
    'public.santa_admin_reset_code(uuid,text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
