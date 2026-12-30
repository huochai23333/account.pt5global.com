-- Synthetic applicants include multiple attempts for the same customer.
-- An administrator adjustment on an unlinked customer is not an application.
set local session_replication_role=replica;
insert into public.wholesale_customers(
  id,customer_kind,unique_name,other_names,assigned_sales_user_id,created_by_user_id,salesman_commission_cohort
)
select pg_temp.ref('f',i),'sales_created','Manual '||lpad(i::text,2,'0'),
  array['Alias '||i],pg_temp.ref('a',4),pg_temp.ref('a',1),'existing'
from generate_series(1,52) i;
set local session_replication_role=origin;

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
  assert public.credit_directory('',true)='{"total":0,"rows":[]}'::jsonb;
  reply:=public.credit_directory('   mANual  ',false,-3,999);
  assert reply->>'total'='52' and jsonb_array_length(reply->'rows')=50;
  assert reply#>>'{rows,0,name}'='Manual 01' and reply#>>'{rows,49,name}'='Manual 50';
  reply:=public.credit_directory('Manual',false,50,50);
  assert reply->>'total'='52' and jsonb_array_length(reply->'rows')=2;
  assert reply#>>'{rows,0,name}'='Manual 51';
  assert public.credit_directory('Manual',false,100,50)='{"total":52,"rows":[]}'::jsonb;
  assert public.credit_directory('zzzz')='{"total":0,"rows":[]}'::jsonb;
  assert public.credit_directory('alias 52')#>>'{rows,0,name}'='Manual 52';
  assert public.credit_directory('Credit Test 9')#>>'{rows,0,customer_type}'='registered_account';
  reply:=public.credit_directory(pg_temp.ref('f',1)::text);
  assert reply @> '{"total":1,"rows":[{"name":"Manual 01","customer_type":"sales_created",
    "applied":false,"lines":[],"pending":0,"unpaid":0}]}';
  assert public.credit_snapshot(pg_temp.ref('f',1)) @> '{"name":"Manual 01","can_manage":true}';
  perform public.credit_action(pg_temp.ref('f',1),'adjust',jsonb_build_object(
    'request_id',gen_random_uuid(),'amount',15,'reason','directory internal detail'));
  assert public.credit_directory('',true)='{"total":0,"rows":[]}'::jsonb;
  reset role;

  insert into credit_private.accounts(customer_id,lines) values(c,array['starter','earned']);
  insert into credit_private.applications(id,customer_id,applicant,lines,status,approved,reason) values
    (gen_random_uuid(),c,pg_temp.ref('a',6),array['starter','earned'],'approved',array['starter','earned'],'private note'),
    (gen_random_uuid(),c,pg_temp.ref('a',6),array['stock'],'pending','{}',null),
    (gen_random_uuid(),pg_temp.ref('c',7),pg_temp.ref('a',7),array['earned'],'rejected','{}','private note'),
    (gen_random_uuid(),pg_temp.ref('c',9),pg_temp.ref('a',9),array['earned'],'pending','{}',null);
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
    "applied":true,"lines":["starter","earned"],"limits":{"starter":200,"earned":250},
    "available":{"starter":140,"earned":230},"used":{"starter":60},"pending":3,"unpaid":1,
    "frozen":false,"overdue":false,"hold":false,"over_limit":false}';
  assert reply#>'{rows,1}' @> '{"name":"Credit Test 7","applied":true,"pending":0}';
  assert reply#>'{rows,2}' @> '{"name":"Credit Test 9","applied":true,"pending":1}';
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
\echo PASS admin-only directory, manual profiles, name and ID, all application states, page bounds and balances
