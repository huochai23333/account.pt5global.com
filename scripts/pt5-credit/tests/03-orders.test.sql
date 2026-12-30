create function pg_temp.mark_paid(n int, denied boolean) returns void language plpgsql as $$
declare o uuid:=pg_temp.ref('e',n); rev int;
begin
  select revision into strict rev from public.customer_inventory_orders where id=o;
  perform pg_temp.jwt(1);
  set local role authenticated;
  begin
    perform public.mark_customer_inventory_order_paid_in_full(o,rev);
    assert not denied, 'cannot mark financed inventory paid prematurely';
  exception when raise_exception then
    if not denied or sqlerrm<>'credit_order_locked' then raise; end if;
  end;
  reset role;
end $$;
do $$
declare c uuid:=pg_temp.ref('c',6);
  proposed jsonb:=pg_temp.draw('e',2,'{"starter":90,"stock":110,"earned":100}')||jsonb_build_object('request_id',gen_random_uuid());
  accepted jsonb:='{"starter":70,"stock":90,"earned":80}';
  response jsonb; decision jsonb; result jsonb; d uuid; bill record; i int; repayment jsonb;
begin
  -- Grant two lines, then add the third. Every component must be independently available.
  insert into credit_private.accounts(customer_id,lines) values(c,array['starter','stock']);
  perform pg_temp.act(6,'draw',proposed,'credit_limit');
  update credit_private.accounts set lines=lines||array['earned'] where customer_id=c;
  perform pg_temp.act(6,'draw',pg_temp.draw('d',1,'{"starter":1}'),'credit_order');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',6,'{"starter":1}'),'credit_order_not_found');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"stock":1}'),'credit_order');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":200.01}'),'credit_limit');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":199.999}'),'credit_amount');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"earned":-1}'),'credit_amount');
  perform pg_temp.act(6,'draw',pg_temp.draw('e',2,'{"starter":90,"stock":110,"earned":100.01}'),'credit_limit');
  perform pg_temp.act(6,'draw',pg_temp.draw('e',3,'{"starter":180,"earned":100.01}'),'credit_limit');
  perform pg_temp.act(6,'draw',proposed||'{"total":900}','credit_conflict');
  perform pg_temp.act(4,'draw',proposed,'credit_forbidden');
  response:=pg_temp.act(6,'draw',proposed);
  d:=(response->>'id')::uuid;
  assert pg_temp.act(6,'draw',proposed)=response;
  perform pg_temp.act(6,'draw',proposed||'{"requested":{"starter":1}}','credit_conflict');
  perform pg_temp.act(6,'draw',proposed-'request_id','credit_conflict');
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":111}'),'credit_limit');
  assert pg_temp.snap(6) @> '{"reserved":{"starter":90,"stock":110,"earned":100},
    "available":{"starter":110,"earned":150},"used":{"starter":0,"earned":0,"stock":0}}';
  assert (select count(*)=1 from credit_private.draws where status='pending');
  assert not exists(select from credit_private.invoices);
  begin
    update public.customer_inventory_orders set purchase_amount=700 where id=pg_temp.ref('e',2);
    assert false,'pending order financial edit';
  exception when raise_exception then assert sqlerrm='credit_order_locked',sqlerrm; end;
  decision:=pg_temp.review(d,accepted);
  perform pg_temp.act(6,'review_draw',decision,'credit_forbidden');
  perform pg_temp.act(3,'review_draw',decision,'credit_forbidden');
  perform pg_temp.act(4,'review_draw',decision,'credit_forbidden');
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,'{"starter":91}'),'credit_limit');
  perform pg_temp.act(5,'review_draw',decision);
  perform pg_temp.act(1,'review_draw',decision,'credit_conflict');
  assert (select status='approved' and approved=accepted and reviewed_by=pg_temp.ref('a',5)
    from credit_private.draws where id=d);
  assert (select count(*)=3 and sum(principal)=240 and bool_and(due_on=issued_on+30)
    from credit_private.invoices where draw_id=d);
  assert pg_temp.snap(6) @> '{"reserved":{"starter":0,"stock":0,"earned":0},
    "available":{"starter":130,"earned":170},"used":{"starter":70,"stock":90,"earned":80}}';
  assert (pg_temp.snap(1)->>'earned')::numeric=250;
  perform pg_temp.mark_paid(2,true);
  perform pg_temp.jwt(6);
  set local role authenticated;
  result:=public.credit_orders('inventory',array[pg_temp.ref('e',2)]);
  assert result->0 @> '{"status":"approved","eligible":false,"amount":240,"remaining":240}';
  reset role;
  -- Partial repayment is immediately reflected. A stale second submission may not repay twice.
  select * into strict bill from credit_private.invoices order by issued_at,id offset 1 limit 1;
  perform pg_temp.act(1,'repay',jsonb_build_object('invoice_id',bill.id,'amount',1,'version',1),'credit_oldest');
  select * into strict bill from credit_private.invoices order by issued_at,id limit 1;
  repayment:=jsonb_build_object('invoice_id',bill.id,'amount',30,'version',1,'request_id',gen_random_uuid());
  perform pg_temp.act(3,'repay',repayment,'credit_forbidden');
  perform pg_temp.act(4,'repay',repayment,'credit_forbidden');
  perform pg_temp.act(6,'repay',repayment,'credit_forbidden');
  perform pg_temp.act(2,'repay',repayment||'{"amount":100}','credit_amount');
  perform pg_temp.act(2,'repay',repayment||jsonb_build_object('paid_on',credit_private.today()+1),'credit_payment_date');
  response:=pg_temp.act(2,'repay',repayment);
  assert pg_temp.act(2,'repay',repayment)=response;
  perform pg_temp.act(5,'repay',repayment,'credit_conflict');
  assert (select count(*)=1 and sum(principal)=30 from credit_private.repayments);
  assert (pg_temp.snap(6)->'used'->>bill.line)::numeric=bill.principal-30;
  i:=0;
  for bill in select * from credit_private.invoices order by issued_at,id loop
    assert (pg_temp.snap(1)->>'earned')::numeric=250;
    i:=i+1;
    perform pg_temp.act((array[1,2,5])[i],'repay',jsonb_build_object('invoice_id',bill.id,
      'version',bill.version,'amount',bill.principal-bill.paid_principal));
  end loop;
  assert pg_temp.snap(6) @> '{"used":{"starter":0,"earned":0,"stock":0},"available":{"starter":200,"earned":250}}';
  perform pg_temp.mark_paid(2,false);
  assert pg_temp.snap(6) @> '{"available":{"starter":200,"earned":280}}';
  assert (select count(*)=4 and sum(principal)=240 from credit_private.repayments);
  -- No stock line means no 50% cap, including a fully financed inventory order.
  d:=(pg_temp.act(6,'draw',pg_temp.draw('e',3,'{"starter":180,"earned":100}'))->>'id')::uuid;
  perform pg_temp.act(1,'review_draw',pg_temp.review(d,'{"starter":180,"earned":100}'));
  assert (select total=credit_private.amount_sum(approved) from credit_private.draws where id=d);
  assert (pg_temp.snap(1)->>'earned')::numeric=280;
  for bill in select * from credit_private.invoices where draw_id=d order by issued_at,id loop
    assert (pg_temp.snap(1)->>'earned')::numeric=280;
    perform pg_temp.act(1,'repay',jsonb_build_object('invoice_id',bill.id,
      'version',bill.version,'amount',bill.principal));
  end loop;
  assert (pg_temp.snap(1)->>'earned')::numeric=294;
  perform pg_temp.mark_paid(3,true);
  begin
    delete from public.customer_inventory_orders where id=pg_temp.ref('e',3);
    assert false,'approved order deletion';
  exception when raise_exception then assert sqlerrm='credit_order_locked',sqlerrm; end;
end $$;
\echo PASS stacking, reservation, partial approval, principal recovery, inventory accumulation, 0% self-pay
