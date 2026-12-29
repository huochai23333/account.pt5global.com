import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { expect, type Page, type TestInfo } from "@playwright/test";
import zh from "../../messages/zh.json" with { type: "json" };
import en from "../../messages/en.json" with { type: "json" };
import type { TeamBoard } from "../../lib/wholesale-teams";
import { app, layout, login, test, type Person, type TeamCase } from "./wholesale-teams-fixture";
import { adminPage, choose, create, endpoint, preview, rejectName, submit, verifyDescription } from "./wholesale-teams-profile";

const leadPage = "/manager/wholesale/team";

test.use({ learningStaffRole: "manager", actionTimeout: 20_000 });
test.setTimeout(240_000);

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

async function review(page: Page, { id, reason }: { id: string; reason: string }, action: "通过" | "驳回") {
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

test("团队名称跟随组长，组长可改简介、管理成员和调组，交接与解散后权限及业绩按当前名单生效", async ({ browser, page, team }, info) => {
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
    await rejectName(page, {
      action: "create", request_id: randomUUID(), description: "", leader_id: first.id,
    }, "Manual " + admin.runId);
    expect(team.read().teams).toEqual([]);
    await create(page, names[0], first, seller);
    await create(page, names[1], second, seller);
    const created = team.read();
    expect(created.leaderProfile).toBe(`  学习验收 ${first.runId}  `);
    expect(created.teams).toMatchObject([
      { leader_id: first.id, name: names[0], description: "" },
      { leader_id: second.id, name: names[1], description: "" },
    ]);
    const [a, b] = created.teams;
    await page.goto(adminPage);
    await expect(page.getByTestId("team-open-" + a.id)).toBeVisible();
    await expect(page.getByTestId("team-open-" + b.id)).toBeVisible();
    await layout(page, info, "admin-teams");

    await test.step("组长资料更名自动同步，同名团队仍按编号区分", async () => {
      team.setSecondProfileName(true);
      try {
        expect(team.read().teams).toEqual([a, { ...b, name: a.name }]);
        await page.reload();
        await expect(page.getByRole("heading", { name: a.name, exact: true })).toHaveCount(2);
        for (const group of [a, b]) {
          await expect(page.getByText("#" + group.id.slice(0, 8), { exact: true })).toBeVisible();
          await page.getByTestId("team-open-" + group.id).click();
          await expect(page.getByTestId("team-detail-" + group.leader_id)).toBeVisible();
          await page.goto(adminPage);
        }
      } finally {
        team.setSecondProfileName(false);
      }
      expect(team.read().teams).toEqual(created.teams);
      await page.reload();
    });

    async function roster(actor: Person, from: string | null, to: string | null) {
      const snapshot = team.verifyMove(actor, from, to);
      expect(snapshot.earnings).toEqual(before.earnings);
      for (const [view, group] of [[north, a], [south, b]] as const) {
        await view.reload();
        await expect(view.getByTestId("team-detail-" + group.leader_id)).toBeVisible();
        await expect(view.getByTestId("team-detail-" + seller.id)).toHaveCount(group.id === to ? 1 : 0);
        if (group.id !== to) await denied(view, team);
      }
    }

    await test.step("管理员和组长均无改名入口，重复名称和任意自定义名称均被拒，组长仍可改简介", async () => {
      await login(south, second, "en", errors);
      for (const view of [north, south]) await view.goto(leadPage);
      await expect(north.getByTestId("team-handover")).toHaveCount(0);
      await expect(north.getByTestId("team-dissolve")).toHaveCount(0);
      await verifyDescription(page, north, team);
    });

    await test.step("两组长同时选人，先提交直接加入，过时提交不能抢走成员", async () => {
      expect(await sellerOnBoard(north, team)).toMatchObject({ stats: null, email: null });
      for (const view of [north, south]) {
        await view.getByTestId("team-add").click();
        await choose(view, seller.runId);
      }
      await submit(north);
      await expect(north.getByTestId("team-detail-" + seller.id)).toBeVisible();
      await south.getByTestId("team-submit").click();
      await expect(south.getByRole("dialog")).toContainText(en.Teams.errors.team_conflict);
      await south.keyboard.press("Escape");
      await roster(first, null, a.id);
      expect((await sellerOnBoard(north, team))?.stats).toMatchObject({
        orders: 1, leads: 1, sales_rmb: 10_000, commission_rmb: before.earnings.amount,
      });
      await member(north, team, before.earnings.commission, "zh", info);
    });

    await test.step("组长从外组调入后仅新团队能看原订单、联系方式及提成", async () => {
      await south.getByTestId("team-add").click();
      await choose(south, seller.runId);
      await expect(south.getByRole("dialog")).toContainText(a.name);
      await submit(south);
      await roster(second, a.id, b.id);
      expect(await sellerOnBoard(north, team)).toMatchObject({ team_id: b.id, stats: null, email: null });
      expect((await sellerOnBoard(south, team))?.stats).toMatchObject({
        orders: 1, leads: 1, sales_rmb: 10_000, commission_rmb: before.earnings.amount,
      });
      expect((await sellerOnBoard(south, team, "?end=2000-12-31"))?.stats).toMatchObject({
        orders: 0, leads: 1, sales_rmb: 0, commission_rmb: 0,
      });
      await member(south, team, before.earnings.commission, "en", info);
    });

    await test.step("组长向外调出，接收方移出成员后另一组可直接添加", async () => {
      await south.getByTestId("team-transfer-" + seller.id).click();
      await choose(south, a.name);
      await submit(south);
      await roster(second, b.id, a.id);
      await north.getByTestId("team-remove-" + seller.id).click();
      await submit(north);
      await roster(first, a.id, null);
      await south.getByTestId("team-add").click();
      await choose(south, seller.runId);
      await submit(south);
      await roster(second, null, b.id);
    });

    await test.step("从外组接任，原组长降为组员，继任者仍能查本人提成", async () => {
      await page.goto(adminPage);
      await page.getByTestId("team-open-" + a.id).click();
      await page.getByTestId("team-handover").click();
      await expect(page.getByTestId("team-submit")).toBeDisabled();
      await choose(page, seller.runId);
      await preview(page, names[2]);
      await submit(page);
      const handed = team.read();
      expect(handed.teams[0]).toMatchObject({ id: a.id, leader_id: seller.id, name: names[2], description: team.description });
      await expect(page.getByText(names[2], { exact: true }).first()).toBeVisible();
      expect(handed.accounts[first.id]).toMatchObject({ team: a.id, role: "salesman", auth: "salesman" });
      expect(handed.accounts[seller.id]).toMatchObject({ team: a.id, role: "manager", auth: "manager" });
      await denied(south, team);
      await denied(north, team);
      await rep.goto(leadPage);
      await expect(rep.getByText(names[2], { exact: true }).first()).toBeVisible();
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
      await preview(page, names[0]);
      await submit(page);
      const suspended = team.read();
      expect(suspended.teams[0]).toMatchObject({ id: a.id, leader_id: first.id, name: names[0], description: team.description });
      await expect(page.getByText(names[0], { exact: true }).first()).toBeVisible();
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

test("管理员仍能处理旧版待审申请，通过后失效冲突项，驳回后归属不变", async ({ page, team }) => {
  const { admin, first, second, seller, names } = team;
  const errors: string[] = [];
  await login(page, admin, "zh", errors);
  await create(page, names[0], first, seller);
  await create(page, names[1], second, seller);
  const [a, b] = team.read().teams;
  const north = team.legacyRequest("north");
  team.legacyRequest("south");
  await review(page, north, "通过");
  const joined = team.read();
  expect(joined.requests).toMatchObject([{ status: "approved", reviewed_by: admin.id }, { status: "invalidated" }]);
  expect(joined.accounts[seller.id].team).toBe(a.id);
  await review(page, team.legacyRequest("transfer"), "通过");
  expect(team.read().accounts[seller.id].team).toBe(b.id);
  await review(page, team.legacyRequest("remove"), "驳回");
  const rejected = team.read();
  expect(rejected.requests[3]).toMatchObject({ status: "rejected", reviewed_by: admin.id });
  expect(rejected.accounts[seller.id].team).toBe(b.id);
  expect(errors).toEqual([]);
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
