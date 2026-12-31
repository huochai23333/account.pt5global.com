-- Synthetic applicants include multiple attempts for the same customer.
-- Interleave manual and registered profiles in name order. Page boundaries must
-- be calculated after excluding every unregistered or unlinked customer.
set local session_replication_role=replica;
insert into public.wholesale_customers(
  id,customer_kind,unique_name,other_names,assigned_sales_user_id,created_by_user_id,salesman_commission_cohort
)
select pg_temp.ref('f',i),'sales_created','Page '||lpad((2*i-3)::text,3,'0')||' Manual',
  array['Alias '||i],pg_temp.ref('a',4),pg_temp.ref('a',1),'existing'
from generate_series(2,52) i;
insert into auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,email_confirmed_at)
select pg_temp.ref('a',100+i),'authenticated','authenticated','page'||i||'@example.invalid',
  '{"role":"client","status":"active"}','{}',now(),now(),now()
from generate_series(1,52) i;
insert into public.wholesale_customers(
  id,registered_user_id,customer_kind,unique_name,other_names,assigned_sales_user_id,created_by_user_id,salesman_commission_cohort
)
select pg_temp.ref('c',100+i),pg_temp.ref('a',100+i),'registered_account','Page '||lpad((2*i)::text,3,'0'),
  array['Linked '||i],pg_temp.ref('a',4),pg_temp.ref('a',1),'existing'
from generate_series(1,52) i;
set local session_replication_role=origin;

-- Force the deferred guard to run inside the test transaction.
create function pg_temp.assert_link_required() returns void language plpgsql as $$
begin
  perform pg_temp.jwt(1);
  begin
    update public.wholesale_customers set registered_user_id=null where id=pg_temp.ref('c',6);
    set constraints public.credit_keep_active_registration immediate;
    assert false,'stranded credit after unlink';
  exception when raise_exception then assert sqlerrm='credit_registration_required',sqlerrm; end;
  assert (select registered_user_id=pg_temp.ref('a',6) from public.wholesale_customers
    where id=pg_temp.ref('c',6));
end $$;

savepoint registration_lifecycle;
do $$
declare c uuid:=pg_temp.ref('c',6); d uuid; bill uuid;
begin
  insert into credit_private.accounts(customer_id,lines) values(c,array['starter']);
  d:=(pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":10}'))->>'id')::uuid;
  perform pg_temp.assert_link_required();
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,'{"starter":10}'));
  perform pg_temp.assert_link_required();
  select id into strict bill from credit_private.invoices where draw_id=d;
  perform pg_temp.act(5,'repay',jsonb_build_object('invoice_id',bill,'amount',10,'version',1));
  perform pg_temp.jwt(1);
  update public.wholesale_customers set registered_user_id=null where id=c;
  set constraints public.credit_keep_active_registration immediate;
  perform pg_temp.snap(1,6,'credit_forbidden');
  perform pg_temp.jwt(1);
  set local role authenticated;
  assert public.credit_directory(c::text)='{"total":0,"rows":[]}'::jsonb;
  reset role;
  assert (select paid_principal=principal from credit_private.invoices where id=bill);
end $$;
rollback to registration_lifecycle;
\echo PASS pending use and unpaid balances require registration, settled history survives unlink

-- Customer 6 has settled wholesale and paid inventory history. A missing login
-- or inconsistent registration must hide both history and previously open lines.
create function pg_temp.assert_credit_unavailable() returns void language plpgsql as $$
declare c uuid:=pg_temp.ref('c',6); actor int;
  orphan text:=pg_temp.ref('a',6)||'/'||gen_random_uuid()||'/identity.png';
begin
  perform pg_temp.jwt(1);
  set local role authenticated;
  assert public.credit_directory(c::text)='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('Credit Test 6')='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory()->>'total'='54';
  assert public.credit_directory(c::text,true)='{"total":0,"rows":[]}'::jsonb;
  reset role;
  foreach actor in array array[1,2,3,4,5,6] loop
    perform pg_temp.snap(actor,6,'credit_forbidden');
    perform pg_temp.jwt(actor);
    set local role authenticated;
    assert public.credit_customers(c::text)='[]'::jsonb;
    assert public.credit_orders('wholesale',array[pg_temp.ref('d',4)])='[]'::jsonb;
    assert public.credit_orders('inventory',array[pg_temp.ref('e',2)])='[]'::jsonb;
    reset role;
  end loop;
  perform pg_temp.act(1,'adjust','{"amount":15,"reason":"unlinked"}','credit_forbidden');
  perform pg_temp.act(1,'freeze','{"frozen":true,"reason":"unlinked"}','credit_forbidden');
  perform pg_temp.act(6,'apply',jsonb_build_object('id',gen_random_uuid(),'lines',jsonb_build_array('earned')),
    'credit_forbidden');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',4,'{"starter":10}'),'credit_forbidden');
  perform pg_temp.act(6,'draw',pg_temp.draw('e',2,'{"earned":10}'),'credit_forbidden');
  perform pg_temp.jwt(6);
  assert not credit_private.file_access(orphan,'upload');
  assert credit_private.file_access(orphan,'delete');
  perform pg_temp.jwt(7);
  assert not credit_private.file_access(orphan,'delete');
end $$;

do $$
declare actor int; reply jsonb; d uuid; bill uuid; c uuid:=pg_temp.ref('c',6);
begin
  assert not has_function_privilege('anon','public.credit_directory(text,boolean,integer,integer)','execute');
  assert not has_function_privilege('service_role','public.credit_directory(text,boolean,integer,integer)','execute');
  foreach actor in array array[2,3,4,5,6,7,8,9] loop
    perform pg_temp.jwt(actor);
    set local role authenticated;
    begin
      perform public.credit_directory();
      assert false,'administrator directory accessible to actor '||actor;
    exception when raise_exception then assert sqlerrm='credit_forbidden',sqlerrm; end;
    reset role;
  end loop;
  perform pg_temp.jwt(1);
  set local role authenticated;
  reply:=public.credit_directory();
  assert reply->>'total'='55' and jsonb_array_length(reply->'rows')=20;
  assert not exists(select from jsonb_array_elements(reply->'rows') r
    where not r @> '{"customer_type":"registered_account","credit_eligible":true}');
  assert public.credit_directory('',true)='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('   mANual  ',false,-3,999)='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('alias 52')='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory(pg_temp.ref('f',1)::text)='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('Linked 52')#>>'{rows,0,name}'='Page 104';
  reply:=public.credit_directory('  pAGe  ',false,-3,999);
  assert reply->>'total'='52' and jsonb_array_length(reply->'rows')=50;
  assert not exists(select from jsonb_array_elements(reply->'rows') with ordinality as r(item,n)
    where (r.item->>'id')::uuid is distinct from pg_temp.ref('c',100+n::int)
      or not r.item @> '{"customer_type":"registered_account","credit_eligible":true}');
  reply:=public.credit_directory('Page',false,50,50);
  assert reply->>'total'='52' and jsonb_array_length(reply->'rows')=2;
  assert reply#>>'{rows,0,name}'='Page 102' and reply#>>'{rows,1,name}'='Page 104';
  assert public.credit_directory('Page',false,52,50)='{"total":52,"rows":[]}'::jsonb;
  assert public.credit_directory('zzzz')='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('Credit Test 9')#>'{rows,0}' @>
    '{"customer_type":"registered_account","credit_eligible":true}';
  reset role;

  -- Exercise the actual customer linkage trigger, then confirm existing paid
  -- orders count after the login is linked. The failed requests leave no account.
  update public.wholesale_customers set registered_user_id=null where id=c;
  assert (select customer_kind='sales_created' and registered_user_id is null
    from public.wholesale_customers where id=c);
  perform pg_temp.assert_credit_unavailable();
  assert not exists(select from credit_private.accounts where customer_id=c);
  assert not exists(select from credit_private.receipts where customer_id=c);
  perform pg_temp.jwt(1);
  update public.wholesale_customers set registered_user_id=pg_temp.ref('a',6) where id=c;
  assert pg_temp.snap(1) @> '{"starter_ok":true,"earned":250,"limits":{"earned":250}}';
  assert pg_temp.snap(6) @> '{"limits":{"earned":250}}';
  perform pg_temp.jwt(1);
  set local role authenticated;
  assert public.credit_directory(c::text) @> '{"total":1,"rows":[{"customer_type":"registered_account",
    "credit_eligible":true,"applied":false,"limits":{"earned":250}}]}';
  reset role;

  insert into credit_private.accounts(customer_id,lines) values(c,array['starter','earned']);
  insert into credit_private.applications(id,customer_id,applicant,lines,status,approved,reason) values
    (gen_random_uuid(),c,pg_temp.ref('a',6),array['starter','earned'],'approved',array['starter','earned'],'private note'),
    (gen_random_uuid(),c,pg_temp.ref('a',6),array['stock'],'pending','{}',null),
    (gen_random_uuid(),pg_temp.ref('c',7),pg_temp.ref('a',7),array['earned'],'rejected','{}','private note'),
    (gen_random_uuid(),pg_temp.ref('c',9),pg_temp.ref('a',9),array['earned'],'pending','{}',null);
  perform pg_temp.assert_link_required();
  d:=(pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":60}'))->>'id')::uuid;
  perform pg_temp.act(2,'review_draw',pg_temp.review(d,'{"starter":60}'));
  select id into strict bill from credit_private.invoices where draw_id=d;
  perform pg_temp.act(6,'extend',jsonb_build_object('invoice_id',bill,'days',5,'version',1));
  perform pg_temp.act(6,'draw',pg_temp.draw('d',3,'{"earned":20}'));
  perform pg_temp.jwt(1);
  set local role authenticated;
  reply:=public.credit_directory('',true);
  assert reply->>'total'='3' and jsonb_array_length(reply->'rows')=3;
  assert reply#>'{rows,0}' @> '{"name":"Credit Test 6","customer_type":"registered_account",
    "credit_eligible":true,"applied":true,"lines":["starter","earned"],"limits":{"starter":200,"earned":250},
    "available":{"starter":140,"earned":230},"used":{"starter":60},"pending":3,"unpaid":1,
    "frozen":false,"overdue":false,"hold":false,"over_limit":false}';
  assert reply#>'{rows,1}' @> '{"name":"Credit Test 9","applied":true,"pending":1}';
  assert reply#>'{rows,2}' @> '{"name":"Credit Test 7","applied":true,"pending":0}';
  assert reply::text !~ 'application_id|applicant|private note|adjustments|files|details|reason|agreement';
  assert public.credit_directory('Manual',true)='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('  cREDIT TEST 7  ',true)->>'total'='1';
  assert public.credit_directory('',true,3,1)='{"total":3,"rows":[]}'::jsonb;
  reset role;
  perform pg_temp.act(1,'freeze','{"frozen":true,"reason":"internal detail"}');
  set local role authenticated;
  reply:=public.credit_directory(c::text,true);
  assert reply#>'{rows,0}' @> '{"frozen":true,"available":{"starter":0,"earned":0}}';
  assert position('internal detail' in reply::text)=0;
  reset role;
end $$;
\echo PASS registered-only admin directory, name, alias and ID, all application states, page bounds and balances

-- Pick customers from the last page by name. Each has a different source of
-- work, so a pending application cannot mask a missing draw or extension sort.
savepoint directory_priority;
set local session_replication_role=replica;
insert into public.user_profiles(user_id,name,email,status,city)
select id,'Page client',email,'active','Shanghai' from auth.users
where id in (pg_temp.ref('a',151),pg_temp.ref('a',152));
insert into public.user_roles_data(user_id,role_id)
select pg_temp.ref('a',n),r.id from generate_series(151,152) n
cross join public.user_roles r where r.role='client';
insert into public.user_workspace_business_access(user_id,business_key,is_enabled)
select pg_temp.ref('a',n),'wholesale',true from generate_series(151,152) n;
insert into public.wholesale_orders(id,order_number,customer_id,sales_user_id,created_by_user_id,order_month,
  customer_payment_currency,customer_payment_amount,status,ordered_at,
  salesman_commission_parameter_version_id,referral_amount_parameter_version_id)
select pg_temp.ref('d',n),'DIRECTORY-'||n,pg_temp.ref('c',customer),pg_temp.ref('a',4),pg_temp.ref('a',1),
  date_trunc('month',now())::date,'USD',120,'unsettled',now(),gen_random_uuid(),gen_random_uuid()
from (values (151,151),(152,152),(153,151)) orders(n,customer);
set local session_replication_role=origin;
insert into credit_private.accounts(customer_id,lines)
select pg_temp.ref('c',n),array['starter'] from generate_series(151,152) n;
insert into credit_private.applications(id,customer_id,applicant,lines,status,approved)
select gen_random_uuid(),pg_temp.ref('c',n),pg_temp.ref('a',n),array['starter'],state,
  case when state='approved' then array['starter'] else '{}'::text[] end
from (values (149,'rejected'),(150,'pending'),(151,'approved'),(152,'approved')) apps(n,state);

create function pg_temp.check_directory(q text, applied boolean, start_at int, expected_total int, ids int[])
returns void language plpgsql as $$
declare reply jsonb; actual uuid[]; expected uuid[];
begin
  perform pg_temp.jwt(1);
  set local role authenticated;
  reply:=public.credit_directory(q,applied,start_at,cardinality(ids));
  reset role;
  assert (reply->>'total')::int=expected_total, 'incorrect filtered count';
  actual:=array(select (item->>'id')::uuid
    from jsonb_array_elements(reply->'rows') with ordinality as r(item,n) order by n);
  expected:=array(select pg_temp.ref('c',i) from unnest(ids) with ordinality as t(i,n) order by n);
  assert actual=expected, format('directory offset %s expected %s, got %s',start_at,ids,actual);
end $$;

do $$
declare app uuid; first_draw uuid; second_draw uuid; other_draw uuid; bill uuid;
begin
  select id into strict app from credit_private.applications where customer_id=pg_temp.ref('c',150);
  first_draw:=(pg_temp.act(151,'draw',pg_temp.draw('d',151,'{"starter":10}'),null,151)->>'id')::uuid;
  second_draw:=(pg_temp.act(151,'draw',pg_temp.draw('d',153,'{"starter":15}'),null,151)->>'id')::uuid;
  other_draw:=(pg_temp.act(152,'draw',pg_temp.draw('d',152,'{"starter":20}'),null,152)->>'id')::uuid;
  perform pg_temp.act(5,'review_draw',pg_temp.review(other_draw,'{"starter":20}'),null,152);
  select id into strict bill from credit_private.invoices where draw_id=other_draw;
  perform pg_temp.act(152,'extend',jsonb_build_object('invoice_id',bill,'days',7,'version',1),null,152);

  -- Within the pending group use name order, not number of tasks. Customer 151
  -- has two tasks while 150 and 152 have one each. Page boundaries split groups.
  perform pg_temp.check_directory('',false,0,55,array[6,9,150,151]);
  perform pg_temp.check_directory('',false,4,55,array[152,7,149,101]);
  perform pg_temp.check_directory('',true,0,7,array[6,9,150,151,152,7,149]);
  perform pg_temp.check_directory(' pAgE ',false,0,52,array[150,151,152,149,101]);
  perform pg_temp.check_directory('Page',false,50,52,array[147,148]);
  perform pg_temp.check_directory('Linked',true,0,4,array[150,151]);
  perform pg_temp.check_directory('Linked',true,2,4,array[152,149]);

  -- Closing only one of two draws keeps 151 pending. Resolving all tasks
  -- restores the history group, even with unpaid principal still outstanding.
  perform pg_temp.act(5,'review_application',jsonb_build_object('id',app,'approved','[]'::jsonb),null,150);
  perform pg_temp.act(151,'withdraw',jsonb_build_object('id',first_draw),null,151);
  perform pg_temp.check_directory('Page',true,0,4,array[151,152,149,150]);
  perform pg_temp.act(1,'review_draw',pg_temp.review(second_draw,'{"starter":15}'),null,151);
  perform pg_temp.check_directory('Page',true,0,4,array[152,149,150,151]);
  perform pg_temp.act(5,'review_extension',jsonb_build_object('invoice_id',bill,'approve',false,'version',2),null,152);
  perform pg_temp.check_directory('Page',false,0,52,array[149,150,151,152,101]);
  perform pg_temp.check_directory('',true,0,7,array[6,9,7,149,150,151,152]);
end $$;
rollback to directory_priority;
\echo PASS global pending-first priority, prior applications, filtered pagination and reordering after decisions

-- Simulate inconsistent historical records without touching live account links.
-- Suppress the normalization trigger only to stage each combination, never for
-- the credit RPCs. Neither registration marker by itself grants access.
do $$
declare c uuid:=pg_temp.ref('c',6); app_id uuid; draw_id uuid; bill_id uuid;
  kind text; actor int; receipt_count int;
begin
  select id into strict app_id from credit_private.applications where customer_id=c and status='pending';
  select id into strict draw_id from credit_private.draws where customer_id=c and status='pending';
  select id into strict bill_id from credit_private.invoices where customer_id=c;
  select count(*) into receipt_count from credit_private.receipts where customer_id=c;
  foreach kind in array array['sales_created','registered_account'] loop
    set local session_replication_role=replica;
    update public.wholesale_customers set customer_kind=kind,
      registered_user_id=case when kind='sales_created' then pg_temp.ref('a',6) end where id=c;
    set local session_replication_role=origin;
    perform pg_temp.assert_credit_unavailable();
    perform pg_temp.jwt(1);
    set local role authenticated;
    assert public.credit_directory('',true,0,1) @> '{"total":2,"rows":[{"name":"Credit Test 9","credit_eligible":true}]}';
    assert public.credit_directory('',true,1,1) @> '{"total":2,"rows":[{"name":"Credit Test 7","credit_eligible":true}]}';
    assert public.credit_directory('',true,2,1)='{"total":2,"rows":[]}'::jsonb;
    reset role;
    foreach actor in array array[1,2,5] loop
      perform pg_temp.act(actor,'review_application',
        jsonb_build_object('id',app_id,'approved',jsonb_build_array('stock')),'credit_forbidden');
      perform pg_temp.act(actor,'review_application',
        jsonb_build_object('id',app_id,'approved','[]'::jsonb),'credit_forbidden');
      perform pg_temp.act(actor,'review_draw',pg_temp.review(draw_id,'{"earned":20}'),'credit_forbidden');
      perform pg_temp.act(actor,'review_extension',
        jsonb_build_object('invoice_id',bill_id,'version',2,'approve',true),'credit_forbidden');
      perform pg_temp.act(actor,'repay',
        jsonb_build_object('invoice_id',bill_id,'version',2,'amount',10),'credit_forbidden');
    end loop;
    perform pg_temp.act(6,'withdraw',jsonb_build_object('id',draw_id),'credit_forbidden');
    assert (select count(*)=receipt_count from credit_private.receipts where customer_id=c);
    assert (select status='pending' from credit_private.applications where id=app_id);
    assert (select status='pending' from credit_private.draws where id=draw_id);
    assert (select paid_principal=0 from credit_private.invoices where id=bill_id);
    assert (select status='pending' from credit_private.extensions where invoice_id=bill_id);
  end loop;
end $$;
\echo PASS both registration fields required, unlinked history masked, no writes or approvals
