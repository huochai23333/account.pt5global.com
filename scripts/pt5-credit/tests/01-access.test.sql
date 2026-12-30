do $$
declare c uuid:=pg_temp.ref('c',6); v jsonb; r text;
begin
  -- A staff view includes history, whereas customers see only final balances.
  assert pg_temp.snap(1) @> '{"starter_ok":true,"earned":250,"adjustment":0}';
  assert pg_temp.snap(1,7) @> '{"starter_ok":false,"earned":10}', 'threshold is strictly > USD 200';
  assert pg_temp.snap(6) @> '{"role":"client","limits":{"earned":250},"available":{"earned":0}}';
  assert not (pg_temp.snap(6) ?| array['earned','adjustment','adjustments']);
  assert pg_temp.snap(2) @> '{"role":"manager","can_manage":true}';
  assert pg_temp.snap(3) @> '{"role":"manager","can_manage":false}';
  assert pg_temp.snap(4) @> '{"role":"salesman","can_manage":false,"applications":[]}';
  assert pg_temp.snap(5) @> '{"role":"finance","can_manage":true}';
  perform pg_temp.snap(7,6,'credit_forbidden');
  perform pg_temp.snap(6,7,'credit_forbidden');
  perform pg_temp.snap(4,7,'credit_forbidden');
  perform pg_temp.snap(8,6,'credit_forbidden');
  perform pg_temp.snap(9,9,'credit_forbidden');
  perform pg_temp.jwt(6);
  set local role authenticated;
  v:=public.credit_customers('',100);
  assert jsonb_array_length(v)=1 and (v#>>'{0,id}')::uuid=c;
  assert public.credit_customers('test 7',100)='[]'::jsonb;
  v:=public.credit_orders('wholesale',array[pg_temp.ref('d',2),pg_temp.ref('d',6)]);
  assert jsonb_array_length(v)=1 and v->0 @> '{"number":"TEST-W-2","eligible":true,"amount":0}';
  reset role;
  perform pg_temp.jwt(4);
  set local role authenticated;
  assert public.credit_customers('test 7',100)='[]'::jsonb;
  assert public.credit_orders('wholesale',array[pg_temp.ref('d',6)])='[]'::jsonb;
  reset role;
  foreach r in array array['authenticated','anon','service_role'] loop
    assert not has_schema_privilege(r,'credit_private','usage');
    assert not exists(select 1 from pg_proc p join pg_namespace ns on p.pronamespace=ns.oid
      where ns.nspname='public' and p.proname in ('submit_customer_inventory_credit_applications',
        'review_customer_inventory_credit_batch','manage_customer_inventory_order_credit',
        'submit_customer_inventory_credit_extension','review_customer_inventory_credit_extension',
        'calculate_customer_inventory_credit_interest','record_customer_inventory_credit_repayment')
      and has_function_privilege(r,p.oid,'execute'));
    assert not exists(select 1 from pg_class t join pg_namespace ns on t.relnamespace=ns.oid
      where ns.nspname='credit_private' and t.relkind='r'
      and has_table_privilege(r,t.oid,'select,insert,update,delete,truncate'));
  end loop;
  assert not exists(select 1 from pg_proc p join pg_namespace ns on p.pronamespace=ns.oid
      where ns.nspname='public' and p.proname like 'credit_%' and has_function_privilege('anon',p.oid,'execute'));
  assert not (select public from storage.buckets where id='credit-evidence');
end $$;
\echo PASS history, scope, role permissions, old facility disabled
