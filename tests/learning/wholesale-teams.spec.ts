import { writeFile } from "node:fs/promises";
import { expect, type Page, type TestInfo } from "@playwright/test";
import zh from "../../messages/zh.json" with { type: "json" };
import { loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";
import type { TeamBoard } from "../../lib/wholesale-teams";
import { test, type Person, type TeamCase } from "./wholesale-teams-fixture";

const app = "http://localhost:3000";
const adminPage = "/admin/wholesale/team";
const leadPage = "/manager/wholesale/team";
const endpoint = "/api/wholesale/teams";

test.use({ learningStaffRole: "manager", actionTimeout: 20_000 });
test.setTimeout(240_000);

async function login(page: Page, actor: Person, locale: "zh" | "en", errors: string[]) {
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

async function layout(page: Page, info: TestInfo, name: string) {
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

async function claim(page: Page, person: "manager" | "salesman", id: string) {
  const en = person === "salesman";
  await page.goto(`/${person}/wholesale/leads`);
  const source = page.getByTestId("lead-source-legacy").filter({ visible: true });
  await expect(source).toContainText(en ? "International Site" : "国际站");
  await source.click();
  await page.getByRole("searchbox", { name: en ? "Search leads" : "搜索线索", exact: true }).fill(id);
  await page.getByTestId("claim-lead-" + id).filter({ visible: true }).click();
  const row = page.getByTestId("sales-lead-row-" + id).filter({ visible: true });
  await expect(row).toContainText(id + "@example.invalid");
  await row.getByRole("heading", { level: 3 }).getByRole("button", { name: `Team ${id}`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(en ? "International Site" : "国际站");
  await dialog.getByRole("button", { name: en ? "Record contact" : "记录联系", exact: true }).click();
  await dialog.getByTestId("sales-lead-action-note").fill("Follow up " + id);
  await dialog.getByTestId("submit-lead-contact").click();
  await expect(dialog).toHaveCount(0);
}

async function choose(page: Page, text: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(text);
  await dialog.getByRole("radio", { name: new RegExp(text) }).click();
}

async function submit(page: Page) {
  const save = page.getByTestId("team-submit");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(save).toHaveCount(0, { timeout: 25_000 });
}

async function create(page: Page, name: string, leader: Person, seller: Person) {
  await page.goto(adminPage);
  await page.getByTestId("team-create").click();
  await page.getByTestId("team-name").fill(name);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(seller.runId);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId("team-submit")).toBeDisabled();
  await choose(page, leader.runId);
  await submit(page);
  await expect(page.getByTestId("team-detail-" + leader.id)).toBeVisible();
}

async function apply(page: Page, seller: Person, reason: string) {
  await page.goto(leadPage);
  await page.getByTestId("team-add").click();
  await choose(page, seller.runId);
  await page.getByTestId("team-reason").fill(reason);
  await submit(page);
  await expect(page.locator("[data-request-id]").filter({ hasText: reason })).toBeVisible();
  await expect(page.getByTestId("team-detail-" + seller.id)).toHaveCount(0);
}

async function review(page: Page, id: string, reason: string, action: "通过" | "驳回") {
  await page.goto("/admin/reviews?tab=teams");
  const item = page.locator(`[data-request-id="${id}"]`);
  await expect(item).toContainText(reason);
  await item.getByRole("button", { name: action, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "确认" + action, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(item).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /审核历史/ })).toBeVisible();
  await expect(item).toHaveCount(0);
  await page.getByRole("button", { name: "审核历史", exact: true }).click();
  await expect(item).toContainText("已" + action);
}

async function denied(page: Page, team: TeamCase) {
  // 不依赖列表隐藏。直接重访旧详情和原始联系记录地址，都必须被服务端拒绝。
  const path = endpoint + "?member=" + team.seller.id;
  for (const link of [path, path + "&lead=" + team.lead]) {
    const response = await page.request.get(link);
    expect([403, 404]).toContain(response.status());
    expect(await response.text()).not.toContain(team.lead);
  }
}

async function sellerOnBoard(page: Page, team: TeamCase, date = "") {
  const response = await page.request.get(endpoint + date);
  expect(response.status()).toBe(200);
  const board: TeamBoard = await response.json();
  return board.people.find((person) => person.user_id === team.seller.id);
}

async function member(page: Page, team: TeamCase, commission: string, locale: "zh" | "en", info: TestInfo) {
  await page.goto(leadPage);
  await expect(page.getByTestId("team-detail-" + team.seller.id)).toBeVisible();
  const history = page.getByTestId("team-toggle-history");
  await expect(history).toHaveText(locale === "zh" ? "查看全部历史" : "View all history");
  await expect(page.getByText(locale === "zh" ? "近 30 天" : "Last 30 days", { exact: true })).toBeVisible();
  await history.click();
  await expect(history).toHaveText(locale === "zh" ? "返回近 30 天" : "Back to last 30 days");
  await history.click();
  await expect(history).toHaveText(locale === "zh" ? "查看全部历史" : "View all history");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 920 });
    await layout(page, info, `team-${locale}-${width}`);
  }
  await page.setViewportSize({ width: locale === "zh" ? 1440 : 390, height: 900 });
  const reading = page.waitForRequest((request) => request.url().includes(endpoint + "?member=" + team.seller.id));
  await page.getByTestId("team-detail-" + team.seller.id).click();
  const params = new URL((await reading).url()).searchParams;
  expect(Date.parse(params.get("end")!) - Date.parse(params.get("start")!)).toBe(29 * 86_400_000);
  const dialog = page.getByRole("dialog", { name: new RegExp(team.seller.runId) });
  await dialog.getByTestId("team-member-record-" + team.lead).click();
  await expect(dialog).toContainText(team.lead + "@example.invalid");
  await expect(dialog).toContainText("Follow up " + team.lead);
  await expect(dialog).toContainText(locale === "zh" ? "国际站" : "International Site");
  await expect(dialog.getByRole("button", { name: /记录联系|Record contact/ })).toHaveCount(0);
  await layout(page, info, "lead-" + locale);
  await dialog.getByTestId("team-member-customers").click();
  await expect(dialog.getByTestId("team-member-record-" + team.customer)).toContainText(team.customerName);
  await dialog.getByTestId("team-member-orders").click();
  await dialog.getByTestId("team-member-record-" + team.order).click();
  await expect(dialog).toContainText(team.number);
  await expect(dialog).toContainText(/9,?000/);
  await dialog.getByTestId("team-member-commissions").click();
  await dialog.getByTestId("team-member-record-" + commission).click();
  await expect(dialog).toContainText(team.number);
  await expect(dialog.getByRole("button", { name: /确认结算|Confirm settlement/ })).toHaveCount(0);
  await layout(page, info, "commission-" + locale);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

test("团队申请、跨组、组长交接和解散后，权限与历史业绩按当前名单生效", async ({ browser, page, team }, info) => {
  const { admin, first, second, seller, names } = team;
  const before = team.read();
  expect(before.teams).toEqual([]);
  expect(before.earnings).toMatchObject({ sales: seller.id, beneficiary: seller.id, status: "pending" });
  expect(before.earnings.amount).toBeGreaterThan(0);
  const errors: string[] = [];
  const north = await browser.newPage({ baseURL: app });
  const south = await browser.newPage({ baseURL: app });
  const rep = await browser.newPage({ baseURL: app });
  try {
    await test.step("尚未带队时保留个人认领和跟进，未授权的团队明细不可读", async () => {
      await login(north, first, "zh", errors);
      await north.goto(leadPage);
      await expect(north.getByTestId("team-unassigned")).toBeVisible();
      await denied(north, team);
      await claim(north, "manager", team.ownLead);
      await login(rep, seller, "en", errors);
      await claim(rep, "salesman", team.lead);
      expect((await rep.request.get(endpoint)).status()).toBe(403);
      expect(team.read()).toMatchObject({
        leadOwners: { [team.ownLead]: first.id, [team.lead]: seller.id },
        contacts: ["Follow up " + team.lead],
      });
    });
    await login(page, admin, "zh", errors);
    await create(page, names[0], first, seller);
    await create(page, names[1], second, seller);
    const created = team.read();
    expect(created.teams).toMatchObject([{ leader_id: first.id }, { leader_id: second.id }]);
    const [a, b] = created.teams;
    await page.goto(adminPage);
    await expect(page.getByTestId("team-open-" + a.id)).toBeVisible();
    await expect(page.getByTestId("team-open-" + b.id)).toBeVisible();
    await layout(page, info, "admin-teams");

    await test.step("两个组长同时申请同一人，首份通过后另一份失效", async () => {
      await login(south, second, "en", errors);
      await apply(north, seller, "Join North");
      await apply(south, seller, "Join South");
      const pending = team.read();
      expect(pending.requests).toMatchObject([
        { kind: "add", status: "pending", to_team_id: a.id, requested_by: first.id },
        { kind: "add", status: "pending", to_team_id: b.id, requested_by: second.id },
      ]);
      expect(pending.accounts[seller.id].team).toBeNull();
      expect(await sellerOnBoard(north, team)).toMatchObject({ stats: null, email: null });
      await denied(north, team);
      await review(page, pending.requests[0].id, "Join North", "通过");
      const joined = team.read();
      expect(joined.requests).toMatchObject([{ status: "approved", reviewed_by: admin.id }, { status: "invalidated" }]);
      expect(joined.accounts[seller.id].team).toBe(a.id);
      expect((await sellerOnBoard(north, team))?.stats).toMatchObject({
        orders: 1, leads: 1, sales_rmb: 10_000, commission_rmb: before.earnings.amount,
      });
      await denied(south, team);
      await member(north, team, before.earnings.commission, "zh", info);
    });

    await test.step("调入审批前旧组保留权限，审批后仅新组查看原订单、联系方式、提成", async () => {
      await apply(south, seller, "Move South");
      const transfer = team.read();
      const move = transfer.requests[2];
      expect(move).toMatchObject({ kind: "transfer", status: "pending", from_team_id: a.id, to_team_id: b.id });
      expect(transfer.accounts[seller.id].team).toBe(a.id);
      await denied(south, team);
      expect((await north.request.get(endpoint + "?member=" + seller.id)).status()).toBe(200);
      await review(page, move.id, "Move South", "通过");
      const moved = team.read();
      expect(moved.accounts[seller.id].team).toBe(b.id);
      expect(moved.earnings).toEqual(before.earnings);
      expect(await sellerOnBoard(north, team)).toMatchObject({ team_id: b.id, stats: null, email: null });
      expect((await sellerOnBoard(south, team))?.stats).toMatchObject({
        orders: 1, leads: 1, sales_rmb: 10_000, commission_rmb: before.earnings.amount,
      });
      expect((await sellerOnBoard(south, team, "?end=2000-12-31"))?.stats).toMatchObject({
        orders: 0, leads: 1, sales_rmb: 0, commission_rmb: 0,
      });
      await denied(north, team);
      await north.reload();
      await expect(north.getByTestId("team-detail-" + first.id)).toBeVisible();
      await expect(north.getByTestId("team-detail-" + seller.id)).toHaveCount(0);
      await member(south, team, before.earnings.commission, "en", info);
    });

    await test.step("移除申请被驳回，原成员及访问权限都保留", async () => {
      await south.getByTestId("team-remove-" + seller.id).click();
      await south.getByTestId("team-reason").fill("Remove from South");
      await submit(south);
      await expect(south.locator("[data-request-id]").filter({ hasText: "Remove from South" })).toBeVisible();
      const pending = team.read();
      expect(pending.requests[3]).toMatchObject({ kind: "remove", status: "pending", requested_by: second.id });
      expect(pending.accounts[seller.id].team).toBe(b.id);
      await review(page, pending.requests[3].id, "Remove from South", "驳回");
      const rejected = team.read();
      expect(rejected.requests[3]).toMatchObject({ status: "rejected", reviewed_by: admin.id });
      expect(rejected.accounts[seller.id].team).toBe(b.id);
      await south.reload();
      await expect(south.getByTestId("team-detail-" + seller.id)).toBeVisible();
    });

    await test.step("从外组接任，原组长降为组员，继任者仍能查本人提成", async () => {
      await page.goto(adminPage);
      await page.getByTestId("team-open-" + a.id).click();
      await page.getByTestId("team-handover").click();
      await expect(page.getByTestId("team-submit")).toBeDisabled();
      await choose(page, seller.runId);
      await submit(page);
      const handed = team.read();
      expect(handed.teams[0]).toMatchObject({ id: a.id, leader_id: seller.id });
      expect(handed.accounts[first.id]).toMatchObject({ team: a.id, role: "salesman", auth: "salesman" });
      expect(handed.accounts[seller.id]).toMatchObject({ team: a.id, role: "manager", auth: "manager" });
      await denied(south, team);
      await denied(north, team);
      await rep.goto(leadPage);
      await expect(rep.getByTestId("team-detail-" + first.id)).toBeVisible();
      await rep.goto("/manager/wholesale/commission?board=salesman");
      await expect(rep.locator('[data-commission-board="salesman"]')).toContainText(team.number);
    });

    await test.step("交接并停用后恢复原组长带队，最终解散并核对所有人员与原提成", async () => {
      await page.goto(adminPage);
      await page.getByTestId("team-open-" + a.id).click();
      await page.getByTestId("team-handover").click();
      await page.getByTestId("team-suspend").check();
      await expect(page.getByTestId("team-submit")).toBeDisabled();
      await choose(page, first.runId);
      await submit(page);
      const suspended = team.read();
      expect(suspended.accounts[seller.id]).toMatchObject({
        status: "suspended", authStatus: "suspended", team: null, role: "salesman", auth: "salesman",
      });
      expect(suspended.accounts[first.id]).toMatchObject({ team: a.id, role: "manager", auth: "manager" });
      for (const group of [a, b]) {
        await page.goto(adminPage);
        await page.getByTestId("team-open-" + group.id).click();
        await page.getByTestId("team-dissolve").click();
        await expect(page.getByTestId("team-submit")).toBeDisabled();
        await page.getByTestId("team-confirm").check();
        await submit(page);
        await page.reload();
        await expect(page.getByTestId("team-create")).toBeVisible();
        await expect(page.getByTestId("team-open-" + group.id)).toHaveCount(0);
      }
      const final = team.read();
      expect(final.teams).toMatchObject([{ archived_at: expect.any(String) }, { archived_at: expect.any(String) }]);
      for (const person of [first, second]) {
        expect(final.accounts[person.id]).toMatchObject({ team: null, role: "salesman", auth: "salesman", status: "active" });
      }
      expect(final.earnings).toEqual(before.earnings);
      await writeFile(info.outputPath("team-receipts.json"), JSON.stringify({ before, created, suspended, final }, null, 2));
    });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([north.close(), south.close(), rep.close()]);
  }
});

test("管理员直接调组、升任退出原团队和账号页交接保护", async ({ page, team }, info) => {
  const { admin, first, second, seller, names } = team;
  const errors: string[] = [];
  const copy = zh.AdminPeople;
  async function account(person: Person) {
    await page.goto("/admin/accounts");
    await expect(page.getByRole("heading", { name: copy.header.title, exact: true })).toBeVisible();
    await page.getByPlaceholder(copy.filters.searchPlaceholder).fill(person.email);
    await page.getByRole("button", { name: copy.actions.adjust, exact: true }).filter({ visible: true }).click();
    const dialog = page.getByRole("dialog").filter({ has: page.getByPlaceholder(copy.dialog.cityPlaceholder) });
    await expect(dialog).toContainText(person.email);
    return dialog;
  }

  await login(page, admin, "zh", errors);
  await create(page, names[0], first, seller);
  await create(page, names[1], second, seller);
  const original = team.read();
  const [a, b] = original.teams;
  await page.getByTestId("team-add").click();
  await choose(page, seller.runId);
  await submit(page);
  const details = page.getByTestId("team-detail-" + seller.id);
  await expect(details).toBeVisible();
  expect(team.read().accounts[seller.id].team).toBe(b.id);
  await page.getByTestId("team-transfer-" + seller.id).click();
  await choose(page, a.name);
  await submit(page);
  await expect(details).toHaveCount(0);
  const moved = team.read();
  expect(moved.requests).toEqual([]);
  expect(moved.accounts[seller.id].team).toBe(a.id);

  const leader = await account(first);
  await expect(leader).toContainText(a.name);
  await expect(leader.getByRole("combobox", { name: copy.dialog.nextRole })).toBeDisabled();
  await expect(leader.getByRole("combobox", { name: copy.dialog.nextStatus })).toBeDisabled();
  await leader.getByRole("link", { name: copy.dialog.handover }).click();
  await expect(page).toHaveURL(app + adminPage + "?handover=" + first.id);
  await expect(page.getByTestId("team-handover")).toBeVisible();
  await expect(page.getByTestId("team-detail-" + first.id)).toBeVisible();
  await expect(details).toBeVisible();

  const member = await account(seller);
  await member.getByRole("combobox", { name: copy.dialog.nextRole }).click();
  await page.getByRole("option", { name: copy.roles.manager, exact: true }).click();
  await expect(member).toContainText(copy.dialog.promote);
  await member.getByPlaceholder(copy.dialog.notePlaceholder).fill("Promotion " + seller.runId);
  await member.getByRole("button", { name: copy.actions.save, exact: true }).click();
  await expect(page.getByText(copy.feedback.saved, { exact: true })).toBeVisible();
  const promoted = team.read();
  expect(promoted.accounts[seller.id]).toMatchObject({ team: null, role: "manager", auth: "manager" });
  expect(promoted.teams).toEqual(original.teams);
  expect(promoted.earnings).toEqual(original.earnings);
  await page.goto(adminPage);
  await page.getByTestId("team-open-" + a.id).click();
  await expect(page.getByTestId("team-detail-" + first.id)).toBeVisible();
  await expect(details).toHaveCount(0);
  expect(await sellerOnBoard(page, team)).toMatchObject({ team_id: null, role: "manager" });
  expect(errors).toEqual([]);
  await writeFile(info.outputPath("team-promotion.json"), JSON.stringify({ moved, promoted }, null, 2));
});
