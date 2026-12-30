import { expect, test, type Page } from "@playwright/test";
import { chooseSelectOption } from "../e2e/helpers/select-control";
import { compileSalesLeadScreen } from "./helpers/compile-sales-lead-screen";

let screen: Awaited<ReturnType<typeof compileSalesLeadScreen>>;
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  screen = await compileSalesLeadScreen(info.outputPath("fixture"));
});

async function openBoard(page: Page, locale: "zh" | "en", admin: boolean) {
  const failures: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(message.text());
  });
  page.on("pageerror", (error) => failures.push(error.message));
  const people = [
    { user_id: "sales-a", name: "Sales A" },
    { user_id: "sales-b", name: "Sales B" },
  ];
  const time = Date.now() - 3_600_000;
  // 前 22 条属于 A，第二条已有确认发件，故待发跨两页。第一条只有手动联系。
  const leads = Array.from({ length: 23 }, (_, i) => {
    const owner = i === 22 ? people[1] : people[0];
    const claimed = new Date(time + i * 60_000).toISOString();
    return {
      id: String(i + 1),
      name: "Lead " + (i + 1),
      latest_source_date: "2026-01-01",
      priority: i === 0 ? "C" : "A",
      category: "Example",
      country: "CA",
      source_kind: "partner",
      status: "claimed",
      claimed_at: claimed,
      expires_at: new Date(time + 86_400_000).toISOString(),
      current_assignee_user_id: owner.user_id,
      assignee_name: owner.name,
      current_assignment_id: "claim-" + i,
      contacts_visible: true,
      contact_channels: ["email"],
      email: "lead" + i + "@example.invalid",
      first_contact_at: i <= 1 ? claimed : null,
      contact_count: i <= 1 ? 1 : 0,
      has_sent_email: i === 1,
    };
  });
  const calls: {
    p_board: string;
    p_pending_email_only?: boolean;
    p_assignee_user_id: string | null;
    p_offset: number;
  }[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://localhost") {
      if (url.pathname === "/screen")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><main id="screen"></main><script src="/app.js"></script>',
        });
      if (url.pathname === "/app.js")
        return route.fulfill({ body: screen.js, contentType: "application/javascript" });
      if (url.pathname === "/app.css") return route.fulfill({ body: screen.css, contentType: "text/css" });
      if (url.pathname === "/rest/v1/rpc/get_sales_lead_page" && request.method() === "POST") {
        const q = request.postDataJSON();
        calls.push(q);
        const filtered = leads.filter(
          (lead) =>
            (q.p_board === "mine"
              ? lead.current_assignee_user_id === "sales-a"
              : q.p_board === "all_claimed" && admin) &&
            (!q.p_assignee_user_id || lead.current_assignee_user_id === q.p_assignee_user_id) &&
            (!q.p_pending_email_only || !lead.has_sent_email) &&
            (!q.p_search || lead.name.includes(q.p_search)),
        );
        return route.fulfill({
          json: {
            dailyLimits: { discord: 2, legacy: 1, partner: 7 },
            offset: q.p_offset,
            limit: q.p_limit,
            totalCount: filtered.length,
            items: filtered.slice(q.p_offset, q.p_offset + q.p_limit),
            salespeople: admin ? people : [],
            boardCounts: { hall: 0, mine: 22, allClaimed: admin ? leads.length : 0, converted: 0 },
          },
        });
      }
    }
    failures.push(url.pathname);
    return route.abort("blockedbyclient");
  });
  await page.goto("http://localhost/screen?locale=" + locale + (admin ? "&admin" : ""));
  await expect.poll(() => (failures.length ? failures : calls[0]?.p_board)).toBe("hall");
  return { leads, calls, failures };
}

const summary = (page: Page, n: number) => page.getByTestId("sales-lead-claim-" + n);
const sequence = (page: Page) =>
  page
    .locator('[data-testid^="sales-lead-claim-"]')
    .evaluateAll((elements) => elements.map((el) => Number(el.getAttribute("data-testid")?.split("-").pop())));
const firstPage = Array.from({ length: 20 }, (_, index) => index + 1);
const pendingPage = [1, ...firstPage.slice(2), 21];

for (const locale of ["zh", "en"] as const) {
  for (const width of [390, 1440]) {
    test(`认领列表和卡片保持认领顺序，管理员组合筛选 · ${locale} ${width}`, async ({ page }, info) => {
      test.setTimeout(45_000);
      const zh = locale === "zh";
      await page.setViewportSize({ width, height: 920 });
      const { leads, calls, failures } = await openBoard(page, locale, true);
      // 首屏夹具为默认上限，后续列表回执必须替换为管理员最新保存的三个值。
      const rules = page.getByTestId("sales-lead-rules");
      await expect(rules.locator("summary")).toContainText(zh
        ? "每日限领 Discord 2 条、国际站 1 条、合作伙伴 7 条"
        : "Daily limits: 2 Discord, 1 International Site and 7 Partner leads");
      await rules.locator("summary").click();
      await expect(rules.locator("p")).toContainText(zh
        ? "每人每天可领取 Discord 2 条、国际站 1 条、合作伙伴 7 条"
        : "Each person can claim 2 Discord leads, 1 International Site lead and 7 Partner leads per day");
      await expect(rules.locator("p")).toContainText(zh
        ? "本人在认领当天主动退回，原来源恢复 1 个名额。"
        : "If you return a lead on the day you claim it, you get one slot back for that source.");
      await expect(rules.locator("p")).toContainText(zh
        ? "跨天退回、管理员代退、转派、提交审核或转客户均不返还名额。"
        : "Later returns, returns by an administrator on your behalf, transfers, review requests and conversions do not restore a slot.");
      expect(await rules.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await rules.screenshot({ path: info.outputPath("rules.png"), animations: "disabled" });
      await rules.locator("summary").click();
      const pending = page.getByRole("checkbox", { name: zh ? "只看待发" : "Pending emails only" });
      const mine = page.getByRole("button", { name: zh ? /^我的线索/ : /^My Leads/ });
      await expect(pending).toHaveCount(0);
      await mine.click();
      await expect.poll(() => sequence(page)).toEqual(firstPage);
      await expect(summary(page, 1)).toContainText(zh ? "暂无发件记录" : "No sent email on record");
      await expect(summary(page, 2)).toContainText(zh ? "邮件已发送" : "Email sent");
      await expect(summary(page, 1).locator("time")).toHaveAttribute("datetime", leads[0].claimed_at);
      await expect(summary(page, 1).locator("time")).toHaveText(/\d+:\d{2}/);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("list.png"), animations: "disabled" });
      await pending.check();
      await expect.poll(() => sequence(page)).toEqual(pendingPage);
      expect(calls.at(-1)).toMatchObject({ p_board: "mine", p_pending_email_only: true, p_offset: 0 });
      await page.getByRole("button", { name: zh ? /^全部认领/ : /^All Claimed/ }).click();
      const assignee = page.getByRole("combobox", { name: zh ? "筛选业务员" : "Filter by salesperson" });
      await expect(pending).toBeChecked();
      await chooseSelectOption(assignee, { value: "sales-b" });
      await expect.poll(() => sequence(page)).toEqual([23]);
      expect(calls.at(-1)).toMatchObject({
        p_board: "all_claimed",
        p_assignee_user_id: "sales-b",
        p_pending_email_only: true,
      });
      await page.getByRole("button", { name: zh ? "卡片" : "Cards", exact: true }).click();
      await expect(page.getByTestId("sales-lead-cards")).toBeVisible();
      await expect(summary(page, 23)).toContainText(zh ? "暂无发件记录" : "No sent email on record");
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("cards.png"), animations: "disabled" });
      leads[22].has_sent_email = true;
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.getByRole("button", { name: zh ? "清除筛选条件" : "Clear filters" }).click();
      await expect.poll(() => sequence(page)).toEqual(firstPage);
      await expect(pending).not.toBeChecked();
      expect(calls.at(-1)?.p_assignee_user_id).toBeNull();
      await chooseSelectOption(assignee, { value: "sales-b" });
      await expect(summary(page, 23)).toContainText(zh ? "邮件已发送" : "Email sent");
      await page.reload();
      await mine.click();
      await expect.poll(() => sequence(page)).toEqual(firstPage);
      expect(failures).toEqual([]);
    });
  }
}

test("业务员仅查看本人线索，末页发完后回到有效页并保持筛选", async ({ page }) => {
  const { calls, leads, failures } = await openBoard(page, "zh", false);
  await expect(page.getByRole("button", { name: /^全部认领/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^我的线索/ }).click();
  const pending = page.getByRole("checkbox", { name: "只看待发" });
  await pending.check();
  await expect.poll(() => sequence(page)).toEqual(pendingPage);
  await page.getByRole("button", { name: "下一页" }).click();
  await expect.poll(() => sequence(page)).toEqual([22]);
  leads[21].has_sent_email = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => sequence(page)).toEqual(pendingPage);
  expect(calls.at(-1)).toMatchObject({ p_board: "mine", p_offset: 0, p_pending_email_only: true });
  await expect(pending).toBeChecked();
  await expect(page.getByRole("button", { name: "下一页" })).toHaveCount(0);
  await page.getByRole("button", { name: /^线索大厅/ }).click();
  await expect(pending).toHaveCount(0);
  await page.getByRole("button", { name: /^我的线索/ }).click();
  await expect.poll(() => sequence(page)).toEqual(firstPage);
  await expect(pending).not.toBeChecked();
  expect(failures).toEqual([]);
});

test("完整列表收到发件确认后保持原位，缺少凭证时显示错误并允许重试", async ({ page }) => {
  const { leads, failures } = await openBoard(page, "zh", false);
  await page.getByRole("button", { name: /^我的线索/ }).click();
  await expect(summary(page, 1)).toContainText("暂无发件记录");
  leads[0].has_sent_email = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(summary(page, 1)).toContainText("邮件已发送");
  expect(await sequence(page)).toEqual(firstPage);
  // 模拟列表服务未给出判断依据，不能把未知状态降级为未发。
  Reflect.deleteProperty(leads[0], "has_sent_email");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("alert")).toContainText("邮件发送状态无法确认");
  await expect(summary(page, 1)).toHaveCount(0);
  leads[0].has_sent_email = true;
  await page.getByRole("button", { name: "重新加载" }).click();
  await expect(summary(page, 1)).toContainText("邮件已发送");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await sequence(page)).toEqual(firstPage);
  expect(failures).toEqual([]);
});
