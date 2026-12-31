import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type { TeamBoard, TeamMemberData } from "../../lib/wholesale-teams";
import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { executeLearningSql as query } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test as base } from "./fixtures";
import { app, layout, login } from "./wholesale-teams-fixture";
import { adminPage, endpoint } from "./wholesale-teams-profile";

type Lead = { id: string; code: string; name: string };
const test = base.extend<{ leads: Lead[] }>({
  leads: [async ({ learningStaff: seller, baseURL }, provide, info) => {
    expect(baseURL).toBe(app);
    const names = [
      "Linden Home", "Linden Home", "Maple Goods", "River Studio", "Oak Market",
      "Pine Decor", "Linden Home", "June Supply", "Elm Living", "Cloud Apparel",
      "Sunny Gifts", "Cove Kids", "Olive Gardenware", "Lake Trading", "Moss Design",
    ];
    const leads = names.map((name, i) => ({
      id: randomUUID(), code: `PT5-${seller.runId.slice(0, 8)}-${101 + i}`, name,
    }));
    const sample = `create temp table sample on commit drop as select * from (values
      ${leads.map(({ id, code, name }, i) =>
        `(${i + 1},'${id}'::uuid,'${randomUUID()}'::uuid,'${code}','${name}')`).join(",")}
    ) s(n,id,assignment,code,name);`;
    // 1 至 5 的跟进时间已过，按最新认领排序时它们全部落在第二页且顺序相反。
    // 第 6 条仅超出首联期限，第 7 条与前两条同名但还没到跟进时间。
    query(`begin;
      ${sample}
      insert into public.sales_leads(id,primary_source_lead_id,latest_source_date,name,category,country,priority,source_url,email)
        select id,code,current_date,name,'Retail','CA','A','https://example.invalid/'||code,code||'@example.invalid' from sample;
      insert into public.sales_lead_assignments(id,lead_id,assignee_user_id,claimed_at,first_contact_at,last_contact_at,
          expires_at,hard_deadline_at)
        select assignment,id,'${seller.id}',claimed,contact,contact,claimed+interval '30 days',claimed+interval '30 days'
        from (select id,assignment,n,now()-(18-n)*interval '6 hours' claimed from sample) s
        cross join lateral (select case when n<>6 then claimed+interval '1 hour' end contact) c;
      update public.sales_leads l set status='claimed',current_assignment_id=a.id,current_assignee_user_id=a.assignee_user_id,
        claimed_at=a.claimed_at,expires_at=a.expires_at,hard_deadline_at=a.hard_deadline_at,
        first_contact_at=a.first_contact_at,last_contact_at=a.last_contact_at,
        next_follow_up_at=case when s.n<>6 then now()+(s.n-6)*interval '6 hours' end
        from sample s join public.sales_lead_assignments a on a.lead_id=s.id
        where l.id=s.id and a.assignee_user_id='${seller.id}';
      commit;`);
    try {
      await provide(leads);
    } finally {
      // 先核对原始编号、负责人和认领关系，外部变更会使整个清理事务回滚。
      const remaining = query(`begin;
        ${sample}
        do $$ begin
          if (select count(*) from sample s join public.sales_leads l on l.id=s.id and l.primary_source_lead_id=s.code
            join public.sales_lead_assignments a on a.id=s.assignment and a.id=l.current_assignment_id and a.lead_id=l.id
            where l.current_assignee_user_id='${seller.id}' and a.assignee_user_id='${seller.id}'
              and l.status='claimed' and l.customer_id is null and a.ended_at is null) <> ${leads.length}
          then raise exception 'overdue_fixture_changed'; end if;
        end $$;
        update public.sales_leads set status='hall',current_assignment_id=null,current_assignee_user_id=null,
          claimed_at=null,first_contact_at=null,last_contact_at=null,next_follow_up_at=null,expires_at=null,hard_deadline_at=null
          where id in (select id from sample) and current_assignee_user_id='${seller.id}';
        delete from public.sales_lead_assignments a using sample s
          where a.id=s.assignment and a.lead_id=s.id and a.assignee_user_id='${seller.id}';
        delete from public.sales_leads l using sample s where l.id=s.id and l.primary_source_lead_id=s.code;
        select (select count(*) from public.sales_leads where id in (select id from sample))+
          (select count(*) from public.sales_lead_assignments where lead_id in (select id from sample));
        commit;`);
      expect(remaining).toBe("0");
      await writeFile(info.outputPath("overdue-cleanup.json"), JSON.stringify({ remaining: Number(remaining) }));
    }
  }, { timeout: 30_000 }],
});

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

test("团队逾期数字直达对应线索，业务明细优先显示逾期并支持按编号筛选", async ({
  page, learningUser, learningStaff: seller, leads,
}, info) => {
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === endpoint && request.method() !== "GET") errors.push(request.method());
  });
  await login(page, learningUser, "zh", errors);
  const boardResponse = await page.request.get(endpoint);
  expect(boardResponse.status()).toBe(200);
  const board: TeamBoard = await boardResponse.json();
  expect(board.people.find((p) => p.user_id === seller.id)?.stats).toMatchObject({ leads: 15, late: 1, overdue: 5 });
  const overdue = leads.slice(0, 5);
  const shortcut = page.getByTestId("team-overdue-" + seller.id);
  const dialog = page.getByRole("dialog", { name: new RegExp(seller.runId) });
  const toggle = dialog.getByTestId("team-member-overdue");
  const records = dialog.getByTestId(/^team-member-record-/);
  const search = dialog.getByRole("searchbox");

  for (const [locale, messages] of [["zh", zh], ["en", en]] as const) {
    const copy = messages.Teams;
    if (locale === "zh") await page.goto(adminPage);
    else {
      await page.context().addCookies([{ name: "bs-locale", value: locale, url: app }]);
      await page.reload();
    }
    await page.getByRole("button", { name: new RegExp("^" + copy.ui.unassigned) }).click();
    await page.getByRole("searchbox", { name: copy.ui.searchPeople }).fill(seller.runId);
    await expect(shortcut).toHaveText("5");
    await shortcut.scrollIntoViewIfNeeded();
    await layout(page, info, `member-${locale}`);
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().startsWith(app + endpoint + "?member=" + seller.id)),
      shortcut.click(),
    ]);
    expect(response.status()).toBe(200);
    const data: TeamMemberData = await response.json();
    expect(data.leads).toHaveLength(15);
    const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" });
    const due = new Map(data.leads.flatMap((lead) => {
      const next = lead.next_follow_up_at && Date.parse(lead.next_follow_up_at);
      return next && next < Date.parse(data.as_of) ? [[lead.id, time.format(next)] as const] : [];
    }));
    expect([...due.keys()].sort()).toEqual(overdue.map((l) => l.id).sort());

    async function checkList(onlyOverdue: boolean) {
      const count = copy.ui.overdueCount.replace("{count}", "5");
      await expect(toggle).toHaveAccessibleName(onlyOverdue ? copy.member.clearOverdue : count);
      await expect(dialog.getByRole("combobox", { name: copy.member.filterFollowUp }))
        .toHaveText(onlyOverdue ? count : copy.member.allLeads);
      await expect(records).toHaveCount(onlyOverdue ? 5 : 10);
      for (const [index, lead] of overdue.entries()) {
        const row = records.nth(index);
        await expect(row).toHaveAttribute("data-testid", "team-member-record-" + lead.id);
        await expect(row).toContainText(lead.name);
        await expect(row).toContainText(lead.code);
        await expect(row).toContainText(copy.member.overdue);
        await expect(row).toContainText(copy.member.scheduledFollowUp.replace("{time}", due.get(lead.id)!));
      }
      await expect(records.filter({ hasText: copy.member.overdue })).toHaveCount(5);
    }

    await checkList(true);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await layout(page, info, `overdue-${locale}-${width}`);
    }
    const source = dialog.getByRole("combobox", { name: messages.SalesLeads.filters.source });
    await source.click();
    await page.getByRole("option", { name: messages.SalesLeads.sources.legacy }).click();
    await expect(dialog).toContainText(copy.member.noResults);
    await source.click();
    await page.getByRole("option", { name: messages.SalesLeads.followup.scope }).click();
    await checkList(true);
    await search.fill(overdue[0].name);
    await expect(records).toHaveCount(2);
    await search.fill(overdue[1].code);
    await expect(records).toHaveCount(1);
    await expect(records).toHaveAttribute("data-testid", "team-member-record-" + overdue[1].id);
    await records.click();
    await expect(dialog).toContainText(overdue[1].code + "@example.invalid");
    await records.click();
    await search.fill(leads[5].code);
    await expect(dialog).toContainText(copy.member.noResults);
    await search.clear();
    await toggle.click();
    await checkList(false);
    await dialog.getByTestId("team-member-customers").click();
    await dialog.getByTestId("team-member-leads").click();
    await checkList(false);
    await layout(page, info, `all-${locale}`);
    await dialog.getByRole("button", { name: messages.DashboardPagination.next, exact: true }).click();
    await expect(records).toHaveCount(5);
    await expect(records.filter({ hasText: copy.member.overdue })).toHaveCount(0);
    await toggle.click();
    await checkList(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.getByTestId("team-detail-" + seller.id).click();
    await checkList(false);
    await search.fill(leads[5].code);
    await expect(records).toHaveCount(1);
    await expect(records).toContainText(copy.member.late);
    await expect(records).not.toContainText(copy.member.overdue);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test.describe("组长查看逾期线索", () => {
  test.use({ learningRole: "manager" });

  test("零逾期无快捷入口，重试仍只看逾期，成员离组后隐藏旧明细", async ({
    page, learningUser: leader, learningStaff: seller, leads,
  }) => {
    const id = randomUUID();
    const errors: string[] = [];
    query(`begin;
      insert into private.wholesale_teams(id,leader_id) values('${id}','${leader.id}');
      insert into private.wholesale_team_members(team_id,user_id) values
        ('${id}','${leader.id}'),('${id}','${seller.id}');
      commit;`);
    try {
      await login(page, leader, "zh", errors);
      await page.goto("/manager/wholesale/team");
      const dialog = page.getByRole("dialog");
      const shortcut = page.getByTestId("team-overdue-" + seller.id);
      await expect(shortcut).toHaveText("5");
      await expect(page.getByTestId("team-overdue-" + leader.id)).toHaveCount(0);
      await page.getByTestId("team-detail-" + leader.id).click();
      await expect(dialog).toContainText(zh.Teams.member.empty);
      await page.keyboard.press("Escape");

      // 只让首次成员请求失败。重试和撤权后展开线索都走真实数据库授权。
      await page.route(app + endpoint + "?member=" + seller.id + "*", async (route) => {
        await expect(dialog).toContainText(zh.Teams.member.loading);
        await route.fulfill({ status: 503, json: { error: "team_unavailable" } });
      }, { times: 1 });
      await shortcut.click();
      await expect(dialog.getByRole("alert")).toHaveText(zh.Teams.errors.team_unavailable);
      await dialog.getByRole("button", { name: zh.Teams.member.retry }).click();
      await expect(dialog.getByTestId(/^team-member-record-/)).toHaveCount(5);

      expect(query(`delete from private.wholesale_team_members where team_id='${id}'
        and user_id='${seller.id}' returning user_id;`)).toBe(seller.id);
      const [denied] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("&lead=" + leads[0].id)),
        dialog.getByTestId("team-member-record-" + leads[0].id).click(),
      ]);
      expect(denied.status()).toBe(403);
      await expect(dialog.getByRole("alert")).toHaveText(zh.Teams.errors.team_forbidden);
      await expect(dialog.getByTestId(/^team-member-record-/)).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("team-detail-" + leader.id)).toBeVisible();
      await expect(shortcut).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      expect(query(`begin;
        delete from private.wholesale_team_members where team_id='${id}' and user_id in ('${leader.id}','${seller.id}');
        delete from private.wholesale_teams where id='${id}' and leader_id='${leader.id}';
        select count(*) from private.wholesale_teams where id='${id}';
        commit;`)).toBe("0");
    }
  });
});
