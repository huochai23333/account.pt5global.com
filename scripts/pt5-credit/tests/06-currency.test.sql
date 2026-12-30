-- The historical USD equivalent must use each settlement day's company rate,
-- while new orders use the live company rate fixed at the time of application.
set local session_replication_role=replica;
update public.wholesale_orders set customer_payment_currency='CNY',customer_payment_amount=2277
where id=pg_temp.ref('d',1);
update public.wholesale_orders set customer_payment_currency='CNY',customer_payment_amount=1386
where id=pg_temp.ref('d',2);
insert into public.wholesale_order_settlements(order_id,settlement_amount,settlement_exchange_rate,settled_on)
values(pg_temp.ref('d',1),693,1,credit_private.today()-2),(pg_temp.ref('d',1),1584,1,credit_private.today()-1);
set local session_replication_role=origin;
insert into credit_private.accounts(customer_id,lines) values(pg_temp.ref('c',6),array['starter','earned']);
do $$
begin
  assert pg_temp.snap(1) @> '{"earned":20,"missing_rates":1}';
  perform pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":200}'),'credit_order');
end $$;
insert into public.exchange_rate(original_currency,target_currency,daily_exchange_rate,rate_date,
  bank_quote,provider_updated_at,provider_rate_date,source,is_day_final)
select 'USD','CNY',rate,day,rate*100,day::timestamp at time zone 'Asia/Shanghai',day,'manual',true
from (values (credit_private.today()-2,7),(credit_private.today()-1,8),(credit_private.today(),7)) r(day,rate);
do $$
declare offer jsonb:=pg_temp.draw('d',2,'{"starter":200}'); d uuid; v jsonb;
begin
  assert pg_temp.snap(1) @> '{"earned":35,"missing_rates":0}';
  perform pg_temp.act(6,'draw',offer||'{"rate":7}','credit_conflict');
  d:=(pg_temp.act(6,'draw',offer||'{"rate":6.93,"currency":"CNY","total":1386}')->>'id')::uuid;
  update public.exchange_rate set daily_exchange_rate=8,bank_quote=800 where rate_date=credit_private.today();
  perform pg_temp.act(5,'review_draw',pg_temp.review(d,'{"starter":200}'));
  assert (select rate=6.93 and total=1386 and currency='CNY' from credit_private.draws where id=d);
  assert (select principal=200 from credit_private.invoices where draw_id=d);
  perform pg_temp.jwt(6);
  set local role authenticated;
  v:=public.credit_orders('wholesale',array[pg_temp.ref('d',2)]);
  assert v->0 @> '{"rate":6.93,"amount":1386,"remaining":200}';
  reset role;
end $$;
\echo PASS historical settlement rates, missing FX, stale quote rejection and locked USD principal
