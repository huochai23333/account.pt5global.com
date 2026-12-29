import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type { Page, TestInfo } from "@playwright/test";
import {
  createLearningUser,
  executeLearningSql as query,
  loginLearningUser,
} from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test as base } from "./fixtures";

export type Person = Awaited<ReturnType<typeof createLearningUser>>;
export const app = "http://localhost:3000";

export async function login(page: Page, actor: Person, locale: "zh" | "en", errors: string[]) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (event) => {
    if (event.type() === "error" && /hydration|react error|missing_message|intl_error/i.test(event.text())) {
      errors.push(event.text());
    }
  });
  await page.setViewportSize({ width: locale === "zh" ? 1440 : 390, height: 900 });
  await page.context().addCookies([{ name: "bs-locale", value: locale, url: app }]);
  await loginLearningUser(page, actor);
  await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "这是一条面向所有角色的本地测试公告" }),
    async () => { await page.keyboard.press("Escape"); });
  await expect(page.locator("html")).toHaveAttribute("lang", locale === "zh" ? "zh-CN" : "en");
}

export async function layout(page: Page, info: TestInfo, name: string) {
  await expect(page.locator("nextjs-portal [data-nextjs-dialog-overlay]")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  for (const dialog of await page.getByRole("dialog").all()) {
    await expect(dialog).toHaveCSS("opacity", "1");
    expect(await dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.x >= -1 && rect.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
    })).toBe(true);
  }
  // 首屏可能仍在水合，截图时保留输入框原有样式，避免给每个字段写入临时内联属性。
  await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled", caret: "initial" });
}

function businessRecords(admin: Person, first: Person, second: Person, seller: Person) {
  const run = admin.runId.slice(0, 12);
  const names = [first, second, seller].map(person => `学习验收 ${person.runId}团队`);
  const description = `团队简介 ${run}`;
  const people = [first.id, second.id, seller.id];
  const participants = [admin.id, ...people].map((id) => `'${id}'`).join(",");
  const staff = people.map((id) => `'${id}'`).join(",");
  const teams = `select id from private.wholesale_teams where leader_id in (${staff})`;
  const customer = randomUUID();
  const customerName = `Customer ${run}`;
  const order = randomUUID();
  const number = `Team-${run}`;
  const lead = randomUUID();
  const ownLead = randomUUID();
  const leads = [lead, ownLead];
  const leadIds = leads.map((id) => `'${id}'`).join(",");

  function setSecondProfileName(duplicate: boolean) {
    const [from, to] = duplicate ? [second, first] : [first, second];
    expect(query(`update public.user_profiles set name='学习验收 ${to.runId}'
      where user_id='${second.id}' and name='学习验收 ${from.runId}' returning user_id;`)).toBe(second.id);
  }

  // 分组前已有一笔结汇订单。提成由正式触发器生成，不在测试中伪造金额。
  function prepare() {
    query(`begin;
      -- 特意保留首尾空格，验证团队名称拼接前会去空格，组长档案不随之被改写。
      update public.user_profiles set name='  学习验收 ${first.runId}  ' where user_id='${first.id}';
      insert into public.wholesale_customers(id,unique_name,created_by_user_id,assigned_sales_user_id,salesman_commission_cohort)
        values ('${customer}','${customerName}','${admin.id}','${seller.id}','new');
      set local request.jwt.claim.sub='${admin.id}';
      insert into public.wholesale_orders(id,order_number,customer_id,created_by_user_id,sales_user_id,
        order_month,ordered_at,customer_payment_amount,customer_payment_currency,product_purchase_amount)
        values('${order}','${number}','${customer}','${admin.id}','${seller.id}',date_trunc('month',now())::date,now(),10000,'CNY',9000);
      insert into public.wholesale_order_settlements(order_id,settlement_amount,settlement_exchange_rate,settled_on)
        values('${order}',10000,1,current_date);
      insert into public.sales_leads(id,primary_source_lead_id,latest_source_date,name,category,country,priority,
          source_url,source_kind,customer_stage,email)
        select id,'TEAM-'||id,current_date,'Team '||id,'Team test','CN','A','https://example.invalid/'||id,
          'legacy','复购客户',id||'@example.invalid' from unnest(array[${leadIds}]::uuid[]) as x(id);
      commit;`);
  }

  // 旧版待审申请只能由隔离的本机夹具预置，目标团队也限定为本用例刚创建的团队。
  function legacyRequest(path: "north" | "south" | "transfer" | "remove") {
    const id = randomUUID();
    const currentTeam = (leader: Person) =>
      `(select id from private.wholesale_teams where id in (${teams}) and leader_id='${leader.id}' and archived_at is null)`;
    const from = path === "transfer" ? currentTeam(first) : path === "remove" ? currentTeam(second) : "null";
    const to = path === "remove" ? "null" : currentTeam(path === "north" ? first : second);
    const kind = from === "null" ? "add" : path;
    const actor = path === "north" ? first : second;
    const reason = `Legacy ${id}`;
    query(`insert into private.wholesale_team_requests(id,kind,member_id,from_team_id,to_team_id,requested_by,reason)
      values ('${id}','${kind}','${seller.id}',${from},${to},'${actor.id}','${reason}');`);
    return { id, reason };
  }

  // 所有终态都直接读本机表，避免用团队页自己的视图作为正确性基准。
  function read() {
    return JSON.parse(query(`select json_build_object(
      'teams', (select coalesce(json_agg(t order by created_at,id),'[]') from (
        select id,name,description,leader_id,created_at,archived_at from private.wholesale_teams where id in (${teams})
      ) t),
      'leaderProfile', (select name from public.user_profiles where user_id='${first.id}'),
      'accounts', (select json_object_agg(p.user_id,json_build_object('team',m.team_id,'role',r.role,
          'status',p.status,'auth',u.raw_app_meta_data->>'role','authStatus',u.raw_app_meta_data->>'status'))
        from public.user_profiles p join auth.users u on u.id=p.user_id
        join public.user_roles_data d on d.user_id=p.user_id join public.user_roles r on r.id=d.role_id
        left join private.wholesale_team_members m on m.user_id=p.user_id where p.user_id in (${staff})),
      'requests', (select coalesce(json_agg(t order by created_at),'[]') from (
        select id,kind,status,from_team_id,to_team_id,requested_by,reviewed_by,reason,created_at
        from private.wholesale_team_requests where member_id='${seller.id}'
      ) t),
      'moves', (select coalesce(json_agg(t order by created_at),'[]') from (
        select team_id,actor_id,kind,request_id,details,created_at from private.wholesale_team_events
        where member_id='${seller.id}' and team_id in (${teams}) and kind in ('add','remove','transfer')
      ) t),
      'leadOwners', (select json_object_agg(id,current_assignee_user_id) from public.sales_leads where id in (${leadIds})),
      'contacts', (select coalesce(json_agg(note),'[]') from public.sales_lead_contact_notes where lead_id='${lead}'),
      'earnings', (select json_build_object('sales',o.sales_user_id,'orderVersion',o.xmin::text,'commission',c.id,
          'amount',c.commission_amount_rmb,'beneficiary',c.beneficiary_user_id,'status',c.status,'version',c.xmin::text)
        from public.wholesale_orders o join public.wholesale_commissions c on c.order_id=o.id
        where o.id='${order}' and c.beneficiary_user_id='${seller.id}')
    );`));
  }

  function verifyMove(actor: Person, from: string | null, to: string | null) {
    const snapshot = read();
    expect(snapshot.requests).toEqual([]);
    expect(snapshot.accounts[seller.id]).toMatchObject({ team: to, role: "salesman", auth: "salesman" });
    const touched = [from, to].filter(Boolean);
    // 调组时两边的操作历史都要指向同一个组长，不能写成管理员审批。
    expect(snapshot.moves.slice(-touched.length)).toEqual(expect.arrayContaining(touched.map((id) =>
      expect.objectContaining({
        team_id: id, actor_id: actor.id, request_id: null, kind: !from ? "add" : to ? "transfer" : "remove",
        details: expect.objectContaining({ from_team_id: from, to_team_id: to }),
      }),
    )));
    return snapshot;
  }

  // 交接会改变团队名称。清理前核对本次管理员的创建记录及所有参与人，遇到外来资料保留现场。
  function cleanup() {
    query(`begin;
      set local lock_timeout='4s';
      do $$ begin
        if exists(select 1 from private.wholesale_teams t where t.id in (${teams}) and not exists (
             select 1 from private.wholesale_team_events e where e.team_id=t.id and e.kind='create' and e.actor_id='${admin.id}'))
          or exists(select 1 from private.wholesale_team_members where team_id in (${teams}) and user_id not in (${staff}))
          or exists(select 1 from private.wholesale_team_events where team_id in (${teams}) and actor_id not in (${participants}))
          or exists(select 1 from public.sales_leads where id in (${leadIds}) and
            (primary_source_lead_id<>'TEAM-'||id or current_assignee_user_id not in (${staff}) or customer_id is not null)) then
          raise exception 'team_fixture_changed';
        end if;
      end $$;
      delete from private.wholesale_team_receipts where actor_id in (${participants});
      delete from private.wholesale_team_events where team_id in (${teams}) and actor_id in (${participants});
      delete from private.wholesale_team_requests where member_id in (${staff}) and requested_by in (${staff});
      delete from private.wholesale_team_members where team_id in (${teams}) and user_id in (${staff});
      delete from private.wholesale_teams where id in (${teams});
      delete from public.admin_user_account_change_logs where actor_user_id='${admin.id}' and target_user_id in (${staff});
      delete from public.admin_auth_metadata_sync where user_id in (${staff});
      update public.sales_leads set status='hall',current_assignee_user_id=null,current_assignment_id=null,
        claimed_at=null,first_contact_at=null,last_contact_at=null,next_follow_up_at=null,expires_at=null,hard_deadline_at=null
        where id in (${leadIds}) and primary_source_lead_id='TEAM-'||id;
      delete from public.sales_lead_contact_notes where lead_id in (${leadIds}) and author_user_id in (${staff});
      delete from public.sales_lead_assignments where lead_id in (${leadIds}) and assignee_user_id in (${staff});
      delete from public.sales_leads where id in (${leadIds}) and primary_source_lead_id='TEAM-'||id;
      delete from public.wholesale_orders where id='${order}' and order_number='${number}' and created_by_user_id='${admin.id}';
      delete from public.wholesale_customers where id='${customer}' and unique_name='${customerName}' and created_by_user_id='${admin.id}';
      commit;`);
    const remaining = query(`select
      (select count(*) from private.wholesale_teams where leader_id in (${staff}))+
      (select count(*) from private.wholesale_team_requests where requested_by in (${staff}))+
      (select count(*) from private.wholesale_team_members where user_id in (${staff}))+
      (select count(*) from private.wholesale_team_events where actor_id in (${participants}))+
      (select count(*) from private.wholesale_team_receipts where actor_id in (${participants}))+
      (select count(*) from public.sales_leads where id in (${leadIds}))+
      (select count(*) from public.wholesale_orders where id='${order}')+
      (select count(*) from public.wholesale_commissions where order_id='${order}')+
      (select count(*) from public.wholesale_customers where id='${customer}');`);
    expect(remaining).toBe("0");
    return { remaining: Number(remaining) };
  }

  return {
    names, description, lead, ownLead, number, order, customer, customerName,
    admin, first, second, seller, prepare, read, cleanup, legacyRequest, verifyMove, setSecondProfileName,
  };
}

export type TeamCase = ReturnType<typeof businessRecords>;

// 先回收业务、审核和关联记录，再由各自账号夹具清理用户。即使正文超时也保留独立清理预算。
export const test = base.extend<{ team: TeamCase }>({
  team: [async ({ learningUser, learningStaff, learningNextStaff, baseURL }, provide, info) => {
    expect(baseURL).toBe(app);
    const second = await createLearningUser("manager");
    try {
      const team = businessRecords(learningUser, learningStaff, second, learningNextStaff);
      team.prepare();
      try {
        await provide(team);
      } finally {
        await writeFile(info.outputPath("teams-cleanup.json"), JSON.stringify(team.cleanup()));
      }
    } finally {
      await second.cleanup();
    }
  }, { timeout: 60_000 }],
});
