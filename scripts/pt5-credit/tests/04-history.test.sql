-- Simulate a settlement status transition without needing actual receipts or FX entries.
-- Only use this on an unrelated, unfinanced USD order. Draw/order guard tests run with triggers enabled.
create function pg_temp.settled(is_settled boolean) returns void language plpgsql as $$
begin
  set local session_replication_role=replica;
  update public.wholesale_orders
    set status=case when is_settled then 'settled' else 'unsettled' end,
        settled_at=case when is_settled then now() end,
        settlement_exchange_rate=case when is_settled then 7.16 end
    where id=pg_temp.ref('d',1);
  set local session_replication_role=origin;
end $$;

do $$
declare c uuid:=pg_temp.ref('c',6); proposal jsonb:=pg_temp.draw('d',2,'{"starter":130,"earned":150}');
  delta jsonb:='{"amount":25,"reason":"private adjustment","expected_limit":250}'; d uuid; d2 uuid; actor int; v jsonb;
begin
  insert into credit_private.accounts(customer_id,lines) values(c,array['starter','earned','stock']);
  perform pg_temp.act(5,'adjust',delta,'credit_forbidden');
  perform pg_temp.act(2,'adjust',delta,'credit_forbidden');
  perform pg_temp.act(1,'adjust',delta);
  perform pg_temp.act(1,'adjust',delta,'credit_conflict');
  assert pg_temp.snap(1) @> '{"adjustment":25,"limits":{"earned":275}}';
  assert pg_temp.snap(6) @> '{"limits":{"earned":275}}';
  foreach actor in array array[1,2,3,5] loop
    v:=pg_temp.snap(actor);
    assert v ?& array['starter_order','reset_on','earned','adjustment','adjustments'];
    assert v @> '{"adjustments":[{"previous_limit":250,"result_limit":275,"reason":"private adjustment"}]}';
    assert v#>>'{starter_order,number}' in ('TEST-W-1','TEST-I-1');
  end loop;
  foreach actor in array array[4,6] loop
    v:=pg_temp.snap(actor);
    assert not (v ?| array['earned','adjustment','adjustments','missing_rates','starter_order','reset_on']);
    assert v::text !~ 'private adjustment|previous_limit|result_limit';
  end loop;
  perform pg_temp.settled(false);
  assert pg_temp.snap(1) @> '{"earned":20,"limits":{"earned":45}}';
  perform pg_temp.act(1,'freeze','{"frozen":true,"reason":"test block"}');
  perform pg_temp.settled(true);
  assert pg_temp.snap(1) @> '{"earned":250,"frozen":true,"limits":{"earned":275},"available":{"starter":0,"earned":0}}';
  perform pg_temp.act(6,'draw',proposal,'credit_blocked');
  perform pg_temp.act(1,'freeze','{"frozen":false,"reason":"release"}');
  d:=(pg_temp.act(6,'draw',proposal)->>'id')::uuid;
  begin
    update public.wholesale_orders set customer_payment_amount=999 where id=pg_temp.ref('d',2);
    assert false,'financial edits should fail';
  exception when raise_exception then assert sqlerrm='credit_order_locked',sqlerrm; end;
  perform pg_temp.rebind(10);
  perform pg_temp.act(2,'review_draw',pg_temp.review(d,proposal->'requested'),'credit_conflict');
  perform pg_temp.act(6,'withdraw',jsonb_build_object('id',d),'credit_forbidden');
  perform pg_temp.act(10,'withdraw',jsonb_build_object('id',d),'credit_forbidden');
  perform pg_temp.rebind(6);
  perform pg_temp.act(6,'withdraw',jsonb_build_object('id',d));
  assert pg_temp.order_two(6) @> '{"status":null,"previous_status":"withdrawn","eligible":true}';
  assert pg_temp.snap(6) @> '{"available":{"starter":200,"earned":275}}';
  d:=(pg_temp.act(6,'draw',proposal)->>'id')::uuid;
  assert pg_temp.order_two(6) @> '{"status":"pending","previous_status":null,"eligible":false}';
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,'{}'));
  assert pg_temp.order_two(6) @> '{"status":null,"previous_status":"rejected","eligible":true}';
  perform pg_temp.rebind(10);
  assert pg_temp.order_two(10) @> '{"status":null,"previous_status":null}';
  perform pg_temp.rebind(6);
  assert pg_temp.snap(6) @> '{"available":{"starter":200,"earned":275}}';
  d:=(pg_temp.act(6,'draw',proposal)->>'id')::uuid;
  perform pg_temp.act(1,'freeze','{"frozen":true,"reason":"stop pending review"}');
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,proposal->'requested'),'credit_blocked');
  perform pg_temp.act(1,'freeze','{"frozen":false,"reason":"release pending review"}');
  perform pg_temp.settled(false);
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,proposal->'requested'),'credit_limit');
  perform pg_temp.settled(true);
  perform pg_temp.act(2,'review_draw',pg_temp.review(d,proposal->'requested'));
  perform pg_temp.settled(false);
  assert pg_temp.snap(6) @> '{"over_limit":true,"used":{"starter":130,"earned":150},"available":{"starter":0,"earned":0}}';
  perform pg_temp.act(6,'draw',pg_temp.draw('d',4,'{"starter":30}'),'credit_blocked');
  perform pg_temp.settled(true);
  assert pg_temp.snap(6) @> '{"over_limit":false,"available":{"starter":70,"earned":125}}';
  -- The manager's own order is included in their scope.
  d2:=(pg_temp.act(6,'draw',pg_temp.draw('d',4,'{"starter":30}'))->>'id')::uuid;
  perform pg_temp.act(2,'review_draw',pg_temp.review(d2,'{"starter":30}'));
  assert (select count(*)=2 from credit_private.draws where reviewed_by=pg_temp.ref('a',2) and status='approved');
  assert (select sum(principal)=310 from credit_private.invoices);
end $$;
\echo PASS freeze, reversal and restoration, rejection, withdrawal, over-limit hold, manager orders

-- Move fixture dates only, testing exact 12-calendar-month boundary and preservation of loans.
set local session_replication_role=replica;
update public.wholesale_orders set ordered_at=(credit_private.today()-interval '12 months') at time zone 'Asia/Shanghai';
update public.customer_inventory_orders set created_at=(credit_private.today()-interval '12 months') at time zone 'Asia/Shanghai';
update credit_private.adjustments set created_at=now()-interval '11 months';
set local session_replication_role=origin;
do $$ begin
  assert pg_temp.snap(1) @> '{"adjustment":0,"earned":0,"limits":{"earned":0},"used":{"starter":160,"earned":150}}';
  assert (select sum(principal)=310 from credit_private.invoices);
end $$;
set local session_replication_role=replica;
update public.customer_inventory_orders set created_at=now() where id=pg_temp.ref('e',1);
set local session_replication_role=origin;
do $$ begin
  assert pg_temp.snap(1) @> '{"adjustment":0,"earned":20,"limits":{"earned":20}}';
end $$;
\echo PASS 12-month reset removes historical adjustments but preserves debt and future new earnings
