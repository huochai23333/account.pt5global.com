-- Each marked pair is a real race on a separate pair of authenticated sessions.
-- The harness checks that one backend blocks the other before committing.
insert into credit_private.accounts(customer_id,lines) values(pg_temp.ref('c',6),array['starter']);

-- @session 1 holds a reservation for 140 out of 200
select pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":140}'));

-- @session 2 would overspend the remaining 60
select pg_temp.act(6,'draw',pg_temp.draw('d',3,'{"starter":140}'),'credit_limit');

-- @session 1 manager grants a portion
select pg_temp.act(2,'review_draw',pg_temp.review(id,'{"starter":130}')) from credit_private.draws;

-- @session 2 finance tries to override the same pending decision
select pg_temp.act(5,'review_draw',pg_temp.review(id,'{"starter":140}'),'credit_conflict') from credit_private.draws;

-- @session 1 records an offline repayment
select pg_temp.act(5,'repay',jsonb_build_object('invoice_id',id,'amount',55,'version',version))
from credit_private.invoices;

-- @session 2 administrator uses the now stale outstanding amount
select pg_temp.act(1,'repay',jsonb_build_object('invoice_id',id,'amount',55,'version',version),'credit_conflict')
from credit_private.invoices;

-- @session 1 removes a different customer's login without committing yet
select pg_temp.jwt(1);
update public.wholesale_customers set registered_user_id=null where id=pg_temp.ref('c',7);

-- @session 2 began with a registered profile but must recheck after acquiring the row lock
select pg_temp.act(1,'adjust','{"amount":10,"reason":"racing unlink"}','credit_forbidden',7);
do $$ begin
  assert not exists(select from credit_private.accounts where customer_id=pg_temp.ref('c',7));
  assert not exists(select from credit_private.adjustments where customer_id=pg_temp.ref('c',7));
end $$;
