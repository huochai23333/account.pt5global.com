-- Use the dedicated runner. These UUIDs only live in a disposable schema clone.
begin;
do $$ begin
  if current_setting('cron.launch_active_jobs', true) is distinct from 'off'
    or exists(select 1 from auth.users) or exists(select 1 from public.wholesale_customers) then
    raise exception 'an empty isolated clone is required';
  end if;
end $$;
-- Empty clones have no production commission parameter versions. Populate
-- synthetic references with triggers off for fixture inserts only.
set local session_replication_role = replica;
insert into private.workspace_business_status(business_key,is_enabled) values ('wholesale',true);
create temporary table actors (id uuid, app_role text, idx int);
insert into actors
select ('6a000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, r, i
from unnest(array['administrator','manager','manager','salesman','finance','client','client','operator','client','client']) with ordinality as a(r, i);
insert into auth.users(id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, email_confirmed_at)
select id, 'authenticated','authenticated','credit'||idx||'@example.invalid',
       jsonb_build_object('role',app_role,'status','active'), '{}', now(), now(), now()
from actors;
insert into public.user_roles(id,role)
select gen_random_uuid(),app_role from (select distinct app_role from actors) r;
insert into public.user_profiles(user_id,name,email,status,city)
select id, 'Credit '||idx, 'credit'||idx||'@example.invalid', 'active', 'Shanghai' from actors;
insert into public.user_roles_data(user_id,role_id)
select a.id,r.id from actors a join public.user_roles r on a.app_role=r.role;
insert into public.user_workspace_business_access(user_id,business_key,is_enabled)
select id, 'wholesale', idx<>9 from actors;
insert into private.wholesale_teams(id,name,leader_id) values
('6b000000-0000-4000-8000-000000000002','Credit 2团队','6a000000-0000-4000-8000-000000000002'),
('6b000000-0000-4000-8000-000000000003','Credit 3团队','6a000000-0000-4000-8000-000000000003');
insert into private.wholesale_team_members(user_id,team_id)
select id,case when idx=3 then '6b000000-0000-4000-8000-000000000003'::uuid
                           else '6b000000-0000-4000-8000-000000000002'::uuid end from actors where idx in (2,3,4);
insert into public.wholesale_customers(id,registered_user_id,assigned_sales_user_id,created_by_user_id,customer_kind,unique_name,salesman_commission_cohort)
select ('6c000000-0000-4000-8000-' || lpad(idx::text, 12,'0'))::uuid,id,
       case when idx=7 then '6a000000-0000-4000-8000-000000000003'::uuid else '6a000000-0000-4000-8000-000000000004'::uuid end,
       '6a000000-0000-4000-8000-000000000001','registered_account','Credit Test '||idx,'existing'
from actors where idx in (6,7,9);
insert into public.wholesale_customers(
  id,customer_kind,unique_name,other_names,assigned_sales_user_id,created_by_user_id,salesman_commission_cohort
) values (
  '6f000000-0000-4000-8000-000000000001','sales_created','Manual 01',array['Alias 1'],
  '6a000000-0000-4000-8000-000000000004','6a000000-0000-4000-8000-000000000001','existing'
);
insert into public.wholesale_orders(id,order_number,customer_id,sales_user_id,created_by_user_id,order_month,
   customer_payment_currency,customer_payment_amount,status,settled_at,settlement_exchange_rate,ordered_at,
   salesman_commission_parameter_version_id,referral_amount_parameter_version_id)
select ('6d000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,'TEST-W-'||i,
       ('6c000000-0000-4000-8000-' || lpad(client::text,12,'0'))::uuid,
       ('6a000000-0000-4000-8000-' || lpad(sales::text,12,'0'))::uuid,
       '6a000000-0000-4000-8000-000000000001', date_trunc('month',now())::date,
       'USD',amt,st,case when st='settled' then now()-interval '2 days' end,
       case when st='settled' then 7.16 end,now() - interval '8 days',gen_random_uuid(),gen_random_uuid()
from (values (1,6,4,4600,'settled'),(2,6,4,280,'unsettled'),(3,6,4,350,'unsettled'),
             (4,6,2,420,'unsettled'),(5,7,3,200,'settled'),(6,7,3,480,'unsettled')) f(i,client,sales,amt,st);
insert into public.customer_inventory_orders(id,order_number,customer_id,sales_user_id,created_by_user_id,
   purchase_amount,actual_payment_amount,currency,payment_status,financial_locked,created_at)
select ('6e000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid, 'TEST-I-'||i,
       '6c000000-0000-4000-8000-000000000006','6a000000-0000-4000-8000-000000000004',
       '6a000000-0000-4000-8000-000000000004',amt,case when paid then amt else 0 end,
       'USD',case when paid then 'paid' else 'awaiting_payment' end,paid,now()-interval '7 days'
from (values (1,400,true),(2,600,false),(3,280,false),(4,450,false)) f(i,amt,paid);
commit;
