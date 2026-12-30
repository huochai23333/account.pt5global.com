-- Prepended in the same psql session as each *.test.sql by run-credit-db.mjs.
-- This file and the test bodies operate solely on synthetic fixtures and roll back.
begin;
set local plpgsql.check_asserts = on;
set local statement_timeout = '30s';
set local lock_timeout = '5s';
do $$ begin
  assert current_setting('cron.launch_active_jobs', true) = 'off';
  assert (select count(*)=10 and bool_and(email like 'credit%@example.invalid') from auth.users);
end $$;
create function pg_temp.ref(k text, n int) returns uuid language sql immutable as $$
  select ('6'||k||'000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.jwt(n int) returns void language plpgsql as $$
declare u uuid := pg_temp.ref('a',n);
begin
  -- These simulate the same claims auth.uid() sees through PostgREST.
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u,
    'app_metadata',(select raw_app_meta_data from auth.users where id=u))::text,true);
end $$;
create function pg_temp.agreement() returns text language sql as $$
  select convert_from(decode('{{AGREEMENT_BASE64}}','base64'),'UTF8')
$$;
-- Caller switches into the real database role. Assertions on the underlying
-- rows are executed with the clone owner's privileges after RESET ROLE.
create function pg_temp.act(actor int, action text, payload jsonb,
  expected_error text default null, customer int default 6)
returns jsonb language plpgsql as $$
declare result jsonb; c uuid:=pg_temp.ref('c',customer);
begin
  perform pg_temp.jwt(actor);
  set local role authenticated;
  begin
    result:=public.credit_action(c,action,jsonb_build_object('request_id',gen_random_uuid())||payload);
    assert expected_error is null, 'expected '||expected_error||' from '||action;
  exception when raise_exception then
    if sqlerrm is distinct from expected_error then raise; end if;
  end;
  reset role;
  return result;
end $$;
create function pg_temp.snap(actor int, customer int default 6, expected_error text default null)
returns jsonb language plpgsql as $$
declare result jsonb; c uuid:=pg_temp.ref('c',customer);
begin
  perform pg_temp.jwt(actor);
  set local role authenticated;
  begin
    result:=public.credit_snapshot(c);
    assert expected_error is null, 'expected '||expected_error||' from snapshot';
  exception when raise_exception then
    if sqlerrm is distinct from expected_error then raise; end if;
  end;
  reset role;
  return result;
end $$;
create function pg_temp.draw(k text, n int, amount jsonb) returns jsonb language sql as $$
  select jsonb_build_object('order_id',pg_temp.ref(k,n),
    'kind',case k when 'd' then 'wholesale' else 'inventory' end,'requested',amount)
$$;
create function pg_temp.review(id uuid, amount jsonb) returns jsonb language sql as $$
  select jsonb_build_object('id',id,'approved',amount)
$$;
create function pg_temp.rebind(n int) returns void language plpgsql as $$
begin
  perform pg_temp.jwt(1);
  update public.wholesale_customers set registered_user_id=null where id=pg_temp.ref('c',6);
  update public.wholesale_customers set registered_user_id=pg_temp.ref('a',n) where id=pg_temp.ref('c',6);
end $$;
create function pg_temp.order_two(n int) returns jsonb language plpgsql as $$
declare result jsonb;
begin
  perform pg_temp.jwt(n);
  set local role authenticated;
  result:=public.credit_orders('wholesale',array[pg_temp.ref('d',2)])->0;
  reset role;
  return result;
end $$;
