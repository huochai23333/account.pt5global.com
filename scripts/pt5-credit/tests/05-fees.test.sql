insert into credit_private.accounts(customer_id,lines) values(pg_temp.ref('c',6),array['starter','earned','stock']);
do $$
declare d uuid;
begin
  d:=(pg_temp.act(6,'draw',pg_temp.draw('d',2,'{"starter":100}'))->>'id')::uuid;
  perform pg_temp.act(1,'review_draw',pg_temp.review(d,'{"starter":100}'));
end $$;
-- Advance the sample bill's dates without changing the machine clock.
create function pg_temp.age_bill(days_past_due int) returns void language plpgsql as $$
begin
  update credit_private.invoices set issued_on=credit_private.today()-30-days_past_due,
    due_on=credit_private.today()-days_past_due;
  update credit_private.extensions set requested_on=credit_private.today()-days_past_due-1;
end $$;
create function pg_temp.bill(n int, rest jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('version',n,'invoice_id',id)||rest from credit_private.invoices
$$;
savepoint original;
do $$
begin
  perform pg_temp.age_bill(0);
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"active","overdue_fee":0,"extension_fee":0}';
  perform pg_temp.act(6,'extend',pg_temp.bill(1,'{"days":7}'),'credit_extension');
  perform pg_temp.age_bill(1);
  assert pg_temp.snap(6) @> '{"overdue":true,"hold":false}';
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"overdue","overdue_fee":0.50,"extension_fee":0}';
  perform pg_temp.act(6,'draw',pg_temp.draw('e',4,'{"stock":15}'),'credit_blocked');
  perform pg_temp.act(5,'repay',pg_temp.bill(1,'{"amount":40.50}'));
  assert (select principal=40 and overdue_fee=0.50 and extension_fee=0 from credit_private.repayments);
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"remaining_principal":60,"overdue_fee":0}';
  -- Started months on the same anchor day bill only the principal still owed then.
  assert (select credit_private.period_fee(i,i.due_on,(i.due_on+interval '1 month')::date)=0.50
    and credit_private.period_fee(i,i.due_on,(i.due_on+interval '1 month')::date+1)=0.80
    from credit_private.invoices i);
  perform pg_temp.act(1,'repay',pg_temp.bill(2,'{"amount":60}'));
  assert pg_temp.snap(6) @> '{"overdue":false,"available":{"starter":200}}';
end $$;
\echo PASS due-day boundary, no extension, overdue block and fee-first repayment
rollback to original;
do $$
begin
  perform pg_temp.act(6,'extend',pg_temp.bill(1,'{"days":61}'),'credit_extension');
  perform pg_temp.act(6,'extend',pg_temp.bill(1,'{"days":15}'));
  perform pg_temp.act(6,'extend',pg_temp.bill(2,'{"days":15}'),'credit_extension');
  perform pg_temp.act(4,'review_extension',pg_temp.bill(2,'{"approve":true}'),'credit_forbidden');
  perform pg_temp.act(3,'review_extension',pg_temp.bill(2,'{"approve":true}'),'credit_forbidden');
  perform pg_temp.act(2,'review_extension',pg_temp.bill(2,'{"approve":true,"days":16}'),'credit_extension');
  assert pg_temp.snap(6) @> '{"hold":false,"overdue":false}';
  perform pg_temp.age_bill(3);
  assert pg_temp.snap(6) @> '{"hold":true,"overdue":false,"available":{"starter":0,"earned":0}}';
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"pending","overdue_fee":0,"extension_fee":0}';
  perform pg_temp.act(6,'draw',pg_temp.draw('d',3,'{"earned":10}'),'credit_blocked');
end $$;
savepoint pending;
do $$
begin
  perform pg_temp.act(5,'review_extension',pg_temp.bill(2,'{"approve":false}'));
  assert pg_temp.snap(6) @> '{"hold":false,"overdue":true}';
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"overdue","overdue_fee":0.50,"extension_fee":0}';
end $$;
rollback to pending;
do $$
begin
  perform pg_temp.act(2,'review_extension',pg_temp.bill(2,'{"approve":true,"days":10}'));
  assert pg_temp.snap(6) @> '{"hold":false,"overdue":false}';
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"extended","overdue_fee":0,"extension_fee":0.50}';
  perform pg_temp.age_bill(10);
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"extended","overdue_fee":0,"extension_fee":0.50}';
  perform pg_temp.age_bill(11);
  assert pg_temp.snap(6)#>'{invoices,0}' @> '{"status":"overdue","overdue_fee":0.50,"extension_fee":0.50,"outstanding":101}';
  perform pg_temp.act(1,'repay',pg_temp.bill(3,'{"amount":101}'));
  assert (select principal=100 and overdue_fee=0.50 and extension_fee=0.50 from credit_private.repayments);
  assert pg_temp.snap(6) @> '{"hold":false,"overdue":false,"available":{"starter":200}}';
end $$;
rollback to pending;
do $$
begin
  perform pg_temp.act(1,'review_extension',pg_temp.bill(2,'{"approve":true}'));
  assert (select approved_days=15 and reviewed_by=pg_temp.ref('a',1) from credit_private.extensions);
end $$;
\echo PASS extension decisions by all three roles, paused fees, new due date, fee separation
