import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, type Browser, type BrowserContext } from "@playwright/test";
import { runLocalSupabaseSql as sql } from "../e2e/helpers/local-supabase";
import { localSqlValue as quote, readLocalPostgresRows } from "../e2e/helpers/local-postgres-query";
import { cleanupFixtureResources } from "./fixture-cleanup-sequence";
import { requireConversionUuid, type SalesLeadConversionManifest } from "./sales-lead-conversion-proof";
import { cleanupLocalSalesLeadConversion } from "./sales-lead-conversion-store";

export type SourceCase = {
  id: string;
  name: string;
  kind: "partner" | "discord" | "legacy";
  stage: string | null;
  sourceId: string;
  contact: string;
  manifest?: SalesLeadConversionManifest;
};

const stages = ["复购客户", "询盘客户", "样单客户", "成交客户", "未分组"];

// 管理员退自己的线索和代他人退回都记为 admin_return，需核对实际结束人。
export function readActorQuota(column: "email" | "user_id", value: string, needsClaimRoom = true) {
  const rows = readLocalPostgresRows<{ user_id: string; claim_count: number; claim_limit: number }>(`
    select p.user_id, limits.partner as claim_limit,
    (select count(*)::integer from public.sales_lead_assignments a
      join public.sales_leads l on l.id=a.lead_id
      where a.assignee_user_id=p.user_id and l.source_kind='partner'
      and (a.ended_reason in ('voluntary_return','admin_return') and a.ended_by_user_id=a.assignee_user_id
           and (a.ended_at at time zone 'Asia/Shanghai')::date = (a.claimed_at at time zone 'Asia/Shanghai')::date) is not true
      and a.claimed_at >= (date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')
      and a.claimed_at < ((date_trunc('day',now() at time zone 'Asia/Shanghai')+interval '1 day') at time zone 'Asia/Shanghai')) as claim_count
    from public.user_profiles p cross join public.sales_lead_daily_limits limits
    where p.${column}=${quote(value)}`);
  expect(rows).toHaveLength(1);
  expect(rows[0].user_id).toMatch(/^[a-f0-9-]{36}$/i);
  // 夹具是合作伙伴线索，只核对这个来源的剩余额度，保留各来源的已有历史。
  if (needsClaimRoom) expect(rows[0].claim_count, "专属账号当天合作伙伴认领额度不足").toBeLessThan(rows[0].claim_limit);
  return rows[0];
}

function makeLead(kind: SourceCase["kind"], stage: string | null = null): SourceCase {
  const id = randomUUID();
  const token = createHash("sha256").update(id).digest("hex");
  const name = "Source " + kind + " " + token.slice(0, 10).replace(/\d/g, n => "abcdefghij"[Number(n)]);
  const sourceId = kind === "legacy" ? "LEGACY-" + token
    : kind === "discord" ? "PT5-DC-" + token.slice(0, 24) : "PT5-E2E-" + id;
  const contact = kind === "legacy" ? "private-" + id : kind === "discord"
    ? "https://discord.gg/" + token.slice(0, 18) : id + "@example.test";
  return { id, name, kind, stage, sourceId, contact };
}

function row({ id, name, sourceId, stage, kind, contact }: SourceCase) {
  const info = { members: 1234, online: 24, language: "English", entry_kind: "invite" };
  // 自由文本特意包含联系方式，便于在列表、详情、SSR 内容中同时检查遮挡。
  return `('${id}',${quote(sourceId)},current_date,${quote(name)},'Dropshipping','CA','A','${kind}',
    ${stage ? quote(stage) : "null"},${kind === "discord" ? quote(JSON.stringify(info)) + "::jsonb" : "null"},
    ${kind === "partner" ? quote(contact) : "null"},${kind === "discord" ? quote(contact) : "null"},
    ${kind === "legacy" ? quote(contact) : "null"},${kind === "legacy" ? "''" : quote("https://example.test/" + id)},
    ${quote("For enquiries " + contact)},${quote("Internal " + contact)})`;
}

function install(leads: SourceCase[]) {
  const inserted = sql(`insert into public.sales_leads (
    id,primary_source_lead_id,latest_source_date,name,category,country,priority,source_kind,customer_stage,
    discord_info,email,community_url,public_contact,source_url,customer_profile,source_notes)
    values ${leads.map(row).join(",")} returning id`);
  expect(inserted.split(/\r?\n/).sort()).toEqual(leads.map(item => item.id).sort());
}

export function checkStoredContact(lead: SourceCase) {
  const customerId = lead.manifest?.customerId;
  requireConversionUuid(customerId);
  expect(sql(`select count(*) from public.wholesale_customers c join public.sales_leads l on l.customer_id=c.id
    where l.id='${lead.id}' and c.id='${customerId}' and c.contact_details like ${quote("%" + lead.contact + "%")}
      and strpos(c.source, l.primary_source_lead_id) > 0 and strpos(c.source, ${quote(lead.contact)}) = 0`)).toBe("1");
}

export function expireCurrentClaim(lead: SourceCase, assignmentId: string | null, owner: string) {
  requireConversionUuid(assignmentId);
  requireConversionUuid(owner);
  // 先校验真实写入的统一 30 天期限，再仅缩短本次合成记录的截止时间，以实测页面撤权。
  expect(sql(`with changed as (
      update public.sales_lead_assignments a set expires_at=now()-interval '1 second',hard_deadline_at=now()-interval '1 second'
      where a.id='${assignmentId}' and a.lead_id='${lead.id}' and a.assignee_user_id='${owner}' and a.ended_at is null
        and a.expires_at=a.claimed_at+interval '30 days' and a.hard_deadline_at=a.expires_at
      returning a.id,a.expires_at
    ) update public.sales_leads l set expires_at=changed.expires_at,hard_deadline_at=changed.expires_at from changed
    where l.id='${lead.id}' and l.current_assignee_user_id='${owner}' and l.current_assignment_id=changed.id
      and l.primary_source_lead_id=${quote(lead.sourceId)} and status='claimed' returning l.id`)).toBe(lead.id);
}

type Actor = { id: string; email: string; password: string; role: "administrator" | "salesman"; name: string };

function localAuth(baseURL: string | undefined) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.PT5_LEAD_FIXTURE_SERVICE_KEY;
  if (!baseURL || baseURL !== process.env.PLAYWRIGHT_BASE_URL || !url || !key ||
      !process.env.PT5_E2E_DATABASE_PROJECT?.startsWith("pt5-e2e-leads-")) {
    throw new Error("请配置专属 pt5-e2e-leads-* 实例和本机认证服务，禁止使用日常项目。");
  }
  // sql 每次都会验 Docker 项目标签、DB/Kong 端口网络、调度器和队列。
  // 新测试只接受空大厅，避免截图或搜索涉及其他人的数据。
  expect(sql("select count(*) from public.sales_leads")).toBe("0");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function createActor(
  auth: ReturnType<typeof localAuth>, actors: Actor[], role: Actor["role"],
) {
  const marker = randomUUID();
  const email = `lead-test-${marker}@example.invalid`;
  const name = "Lead test " + marker.slice(0, 8);
  const password = "Local!" + randomUUID();
  const result = await auth.auth.admin.createUser({
    email, password, email_confirm: true, app_metadata: { role, status: "active" },
    user_metadata: { name, business_board: "wholesale" },
  });
  if (result.error || !result.data.user) throw new Error("本地测试账号创建失败");
  const id = result.data.user.id;
  requireConversionUuid(id);
  const actor = { id, email, name, password, role };
  actors.push(actor);
  expect(sql(`begin;
    update public.user_profiles set name='${name}',status='active'
      where user_id='${id}' and exists(select 1 from auth.users where id='${id}' and email='${email}') returning user_id;
    delete from public.user_roles_data where user_id='${id}';
    insert into public.user_roles_data(user_id,role_id)
      select '${id}',id from public.user_roles where role='${role}' returning user_id;
    commit;`).split(/\r?\n/)).toEqual([id, id]);
  return actor;
}

async function removeActor(auth: ReturnType<typeof localAuth>, actor: Actor) {
  const { id, email } = actor;
  sql(`begin;
    do $$ begin
      if not exists (select 1 from auth.users where id='${id}' and email='${email}' for update)
        or exists (select 1 from public.sales_lead_assignments where assignee_user_id='${id}')
        then raise exception 'unexpected_actor_state'; end if;
    end $$;
    delete from auth.sessions where user_id='${id}';
    delete from public.wholesale_customers where registered_user_id='${id}' and created_by_user_id='${id}';
    commit;`);
  const deleted = await auth.auth.admin.deleteUser(id);
  if (deleted.error) throw new Error("本次合成账号未能删除");
  expect(sql(`select count(*) from auth.users where id='${id}'`)).toBe("0");
}

function removeLeads(leads: SourceCase[], actors: Actor[]) {
  const ids = leads.map(lead => quote(lead.id)).join(",");
  const users = actors.map(actor => quote(actor.id)).join(",");
  // 只回收本次随机编号、名称和来源三者完全匹配的记录。出现未登记的客户或其他人的认领时整体停下。
  const expected = leads.map(lead =>
    `('${lead.id}'::uuid,${quote(lead.sourceId)},${quote(lead.name)})`).join(",");
  sql(`begin;
    do $$ begin
      perform 1 from public.sales_leads where id in (${ids}) for update;
      if exists (select 1 from public.sales_leads where id in (${ids}) and
        ((id,primary_source_lead_id,name) not in (${expected}) or customer_id is not null))
        or exists (select 1 from public.sales_lead_assignments where lead_id in (${ids})
          and (assignee_user_id not in (${users}) or claimed_by_user_id not in (${users})))
        then raise exception 'unexpected_lead_state'; end if;
    end $$;
    update public.sales_leads set status='hall', current_assignment_id=null, current_assignee_user_id=null
      where id in (${ids});
    delete from public.sales_lead_assignments where lead_id in (${ids});
    delete from public.sales_leads where id in (${ids});
    commit;`);
  expect(sql(`select count(*) from public.sales_leads where id in (${ids})`)).toBe("0");
}

export async function withLeadSources(
  browser: Browser, baseURL: string | undefined,
  run: (fixture: { admin: Actor; first: Actor; second: Actor; leads: SourceCase[];
    pageFor: (actor: Actor) => ReturnType<BrowserContext["newPage"]> }) => Promise<void>,
  options: { testDailyLimits?: boolean } = {},
) {
  const auth = localAuth(baseURL);
  const actors: Actor[] = [], contexts: BrowserContext[] = [];
  const leads = [makeLead("partner"), makeLead("discord"), ...stages.map(stage => makeLead("legacy", stage))];
  // 各来源都比默认上限多一条，退回后用另一条线索验证名额是否恢复。
  if (options.testDailyLimits) {
    leads.push(makeLead("discord"), makeLead("legacy", stages[0]),
      ...Array.from({ length: 5 }, () => makeLead("partner")));
  }
  const errors: unknown[] = [];
  let installing = false;
  try {
    const admin = await createActor(auth, actors, "administrator");
    const first = await createActor(auth, actors, "salesman");
    const second = await createActor(auth, actors, "salesman");
    installing = true;
    install(leads);
    const pageFor = async (actor: Actor) => {
      const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 920 } });
      contexts.push(context);
      await context.addCookies([{ name: "bs-locale", url: baseURL!, value: "zh" }]);
      const allowed = new Set([new URL(baseURL!).origin, new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin]);
      await context.route("**/*", route => allowed.has(new URL(route.request().url()).origin)
        ? route.continue() : route.abort("blockedbyclient"));
      const page = await context.newPage();
      const path = actor.role === "administrator" ? "/admin" : "/salesman";
      await page.goto("/login");
      await page.locator('input[name="email"]').fill(actor.email);
      await page.locator('input[name="password"]').fill(actor.password);
      await page.locator('form button[type="submit"]').click();
      await expect(page).toHaveURL(new RegExp(path + "/home"), { timeout: 45_000 });
      await page.goto(path + "/wholesale/leads");
      await expect(page.getByTestId("lead-source-partner")).toBeVisible({ timeout: 30_000 });
      return page;
    };
    await run({ admin, first, second, leads, pageFor });
  } catch (error) { errors.push(error); }
  try {
    await cleanupFixtureResources(
      ...contexts.map(context => () => context.close()),
      ...leads.map(lead => async () => { if (lead.manifest) cleanupLocalSalesLeadConversion(lead.manifest); }),
      async () => { if (installing) removeLeads(leads, actors); },
      ...actors.map(actor => () => removeActor(auth, actor)),
    );
  } catch (error) { errors.push(...(error instanceof AggregateError ? error.errors : [error])); }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, "三类线索独立验收或清理失败");
}
