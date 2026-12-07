-- Проверки логики Тайного Санты. Запускать через execute_sql на ПУСТОЙ базе.
-- Всё откатывается финальным исключением: ожидаемый результат — ошибка с текстом ALL_TESTS_PASSED.
do $$
declare
  r jsonb;
  r2 jsonb;
  i int;
  run int;
  n int;
  k text;
  st jsonb;
  self_hits int;
  bad int;
begin
  if exists (select 1 from santa.participants) then
    raise exception 'NOT_EMPTY';
  end if;

  -- duplicate (без учёта регистра — ключ считает сервер, сюда приходит уже нижний регистр)
  update santa.settings set deadline = null where id = 1;
  r := public.santa_submit('Ivan_Petrov', 'ivan_petrov', 'книгу', null, 'h1', 'ipA');
  if not (r->>'ok')::bool then raise exception 'FAIL: submit ok %', r; end if;
  r := public.santa_submit('ivan_petrov', 'ivan_petrov', null, null, 'h2', 'ipB');
  if r->>'error' is distinct from 'duplicate' then raise exception 'FAIL: duplicate %', r; end if;

  -- invalid
  r := public.santa_submit('ab', 'ab', null, null, 'h3', 'ipC');
  if r->>'error' is distinct from 'invalid' then raise exception 'FAIL: invalid %', r; end if;

  -- rate_limited: 5 записок с одного IP проходят, 6-я нет
  for i in 1..5 loop
    r := public.santa_submit('Rate_' || i, 'rate_' || i, null, null, 'hr' || i, 'ipRATE');
    if not (r->>'ok')::bool then raise exception 'FAIL: rate prefix % %', i, r; end if;
  end loop;
  r := public.santa_submit('Rate_6', 'rate_6', null, null, 'hr6', 'ipRATE');
  if r->>'error' is distinct from 'rate_limited' then raise exception 'FAIL: rate_limited %', r; end if;

  -- not_open: до дедлайна тянуть нельзя
  r := public.santa_draw('ivan_petrov', 'h1');
  if r->>'error' is distinct from 'not_open' then raise exception 'FAIL: not_open %', r; end if;
  -- (неудачная попытка из-за фазы не должна считаться ошибкой кода)
  if (select failed_attempts from santa.participants where name_key = 'ivan_petrov') <> 0 then
    raise exception 'FAIL: not_open counted as failed attempt';
  end if;

  -- closed: после дедлайна записки не принимаются
  update santa.settings set deadline = now() - interval '1 minute' where id = 1;
  r := public.santa_submit('Late_One', 'late_one', null, null, 'hl', 'ipL');
  if r->>'error' is distinct from 'closed' then raise exception 'FAIL: closed %', r; end if;
  st := public.santa_state();
  if st->>'phase' is distinct from 'drawing' then raise exception 'FAIL: phase drawing %', st; end if;

  -- lockout: 5 неверных кодов → 6-я попытка с верным кодом заблокирована
  for i in 1..5 loop
    r := public.santa_draw('rate_1', 'wrong');
    if r->>'error' is distinct from 'bad_credentials' then raise exception 'FAIL: wrong code % %', i, r; end if;
  end loop;
  r := public.santa_draw('rate_1', 'hr1');
  if r->>'error' is distinct from 'locked' then raise exception 'FAIL: locked %', r; end if;

  -- unknown name → bad_credentials
  r := public.santa_draw('nobody_here', 'x');
  if r->>'error' is distinct from 'bad_credentials' then raise exception 'FAIL: unknown %', r; end if;

  -- again: повторное вытягивание возвращает ту же записку и не тратит новую
  r := public.santa_draw('ivan_petrov', 'h1');
  if not (r->>'ok')::bool or (r->>'again')::bool then raise exception 'FAIL: first draw %', r; end if;
  st := public.santa_state();
  r2 := public.santa_draw('ivan_petrov', 'h1');
  if not (r2->>'again')::bool or r2->'target'->>'name' is distinct from r->'target'->>'name' then
    raise exception 'FAIL: again % vs %', r2, r;
  end if;
  if (public.santa_state()->>'remaining')::int <> (st->>'remaining')::int then
    raise exception 'FAIL: again spent a note';
  end if;
  if r->'target'->>'name' = 'Ivan_Petrov' then raise exception 'FAIL: drew self'; end if;

  -- drawing_started: после первого вытягивания нельзя менять дедлайн и удалять
  r := public.santa_admin_set_deadline(now() + interval '1 day');
  if r->>'error' is distinct from 'drawing_started' then raise exception 'FAIL: deadline after draw %', r; end if;
  r := public.santa_admin_delete((select id from santa.participants where name_key = 'rate_2'));
  if r->>'error' is distinct from 'drawing_started' then raise exception 'FAIL: delete after draw %', r; end if;

  -- reset code снимает блок
  r := public.santa_admin_reset_code((select id from santa.participants where name_key = 'rate_1'), 'newhash');
  if not (r->>'ok')::bool then raise exception 'FAIL: reset %', r; end if;
  r := public.santa_draw('rate_1', 'newhash');
  if not (r->>'ok')::bool then raise exception 'FAIL: draw after reset %', r; end if;

  -- admin list / pairs
  r := public.santa_admin_list();
  if jsonb_array_length(r->'items') <> 6 then raise exception 'FAIL: list %', r; end if;
  r := public.santa_admin_pairs();
  if jsonb_array_length(r->'pairs') <> 2 then raise exception 'FAIL: pairs %', r; end if;

  -- too_few
  delete from santa.participants;
  update santa.settings set deadline = null where id = 1;
  perform public.santa_submit('Solo_One', 'solo_one', null, null, 'hs', 'ipS');
  update santa.settings set deadline = now() - interval '1 minute' where id = 1;
  if public.santa_state()->>'phase' is distinct from 'too_few' then raise exception 'FAIL: too_few phase'; end if;
  r := public.santa_draw('solo_one', 'hs');
  if r->>'error' is distinct from 'too_few' then raise exception 'FAIL: too_few draw %', r; end if;

  -- no_deadlock: 400 полных розыгрышей
  self_hits := 0;
  bad := 0;
  for run in 1..400 loop
    delete from santa.participants;
    n := 2 + floor(random() * 11)::int;
    insert into santa.participants (name, name_key, code_hash)
      select 'P' || g, 'p' || g, 'c' || g from generate_series(1, n) g;
    update santa.settings set deadline = now() - interval '1 minute' where id = 1;
    for k in select name_key from santa.participants order by random() loop
      r := public.santa_draw(k, 'c' || substr(k, 2));
      if not coalesce((r->>'ok')::bool, false) then
        bad := bad + 1;
      elsif lower(r->'target'->>'name') = k then
        self_hits := self_hits + 1;
      end if;
    end loop;
    if bad > 0 or self_hits > 0 then raise exception 'FAIL: no_deadlock run % n % bad % self %', run, n, bad, self_hits; end if;
    if exists (select 1 from santa.participants where taken_by is null) then raise exception 'FAIL: untaken note run %', run; end if;
    if (select count(distinct taken_by) from santa.participants) <> n then raise exception 'FAIL: someone took two run %', run; end if;
    if public.santa_state()->>'phase' is distinct from 'finished' then raise exception 'FAIL: finished phase'; end if;
  end loop;

  -- privileges
  if has_function_privilege('anon', 'public.santa_state()', 'execute') then raise exception 'FAIL: anon can execute'; end if;
  if has_function_privilege('authenticated', 'public.santa_draw(text,text)', 'execute') then raise exception 'FAIL: authenticated can execute'; end if;
  if has_schema_privilege('anon', 'santa', 'usage') then raise exception 'FAIL: anon schema usage'; end if;
  if not has_function_privilege('service_role', 'public.santa_draw(text,text)', 'execute') then raise exception 'FAIL: service_role cannot execute'; end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
