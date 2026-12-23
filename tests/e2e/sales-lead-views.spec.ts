import { expect, test, type Page, type Locator } from "@playwright/test";
import { execFileSync } from "node:child_process";
import type { SalesLeadPageData } from "../../lib/sales-leads-types";
import { readDisposablePostgresTarget } from "../test-support/disposable-fixture";
import { loginAs, setTestLocale } from "./helpers/auth";

const rows = (page: Page) => page.locator('[data-testid^="sales-lead-row-"]');
const mode = (page: Page, label: string) => page.getByRole("button", { name: label, exact: true });

// 三组场景共用同一展示页面：偏好与查询保持、极端资料、浏览器存储不可用。
// 登录可能确认公告；下方响应替换不写线索库，也不证明真实导入或权限终态。
async function checkLayout(page: Page, area: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const issues = await area
    .locator("p, h3, h4, dt, dd, button")
    .evaluateAll((nodes) => nodes
      .filter((node) => {
        const box = node.getBoundingClientRect();
        if (!box.width || !box.height || node.classList.contains("sr-only")) return false;
        return box.width < 18 && (node.textContent?.length ?? 0) > 4 ||
          node.scrollWidth > node.clientWidth + 2;
      })
      .map((node) => node.textContent?.slice(0, 50)),
    );
  expect(issues).toEqual([]);
}
async function expandedArea(page: Page, row: Locator, label: string) {
  const button = row.getByRole("button", { name: label, exact: true });
  const id = await button.getAttribute("aria-controls");
  await button.click();
  // 点击后文案会变成“收起资料”，用内容关联标识定位同一按钮，避免仍按旧文案查找。
  await expect(row.locator(`button[aria-controls="${id}"]`)).toHaveAttribute("aria-expanded", "true");
  return page.locator(`[id="${id}"]`);
}

async function expectMaskedPreview(area: Locator, locale: "zh" | "en" = "zh") {
  await expect(area.getByText(locale === "zh" ? "认领后可查看联系方式" : "Claim this lead to see contact details", { exact: true })).toBeVisible();
  await expect(area.locator("li").first()).toBeVisible();
  await expect(area.locator("a[href]")).toHaveCount(0);
  await expect(area.getByTestId("profile-summary")).toHaveCount(0);
  await expect(area.locator("dt").filter({ hasText: /客户画像|资料来源|联系话术|客户帐号|邮箱|电话|WhatsApp|Customer profile|Information source|Email|Phone/ })).toHaveCount(0);
}

test.describe("sales lead display modes", () => {
  test.beforeEach(({ baseURL }) => {
    // 查询页也会释放过期认领；固定种子只能进入可重建的专属实例。
    readDisposablePostgresTarget({
      baseURL,
      supabaseURL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      mode: process.env.PT5_E2E_FIXTURE_MODE,
      project: process.env.PT5_E2E_DATABASE_PROJECT,
      container: process.env.PT5_E2E_DATABASE_CONTAINER,
    }, (args) => execFileSync("docker", args, {
      encoding: "utf8", timeout: 12_000, windowsHide: true,
    }).trim());
  });
  // 截图按测试和重试分目录；整轮运行还须使用独立 --output 目录，保护历史证据。
  test.setTimeout(180_000);
  for (const role of ["administrator", "salesman"] as const) {
    test(`${role}: preference, pagination, search and complete information`, async ({ page }, testInfo) => {
      await loginAs(page, role);
      const path = `/${role === "administrator" ? "admin" : role}/wholesale/leads`;
      await page.goto(path);
      await expect(mode(page, "列表")).toHaveAttribute("aria-pressed", "true");
      await expect(rows(page).first()).toBeVisible();
      await page.getByRole("button", { name: "下一页", exact: true }).click();
      await expect(page.getByRole("button", { name: "上一页", exact: true })).toBeEnabled();
      const ids = await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
      await mode(page, "卡片").click();
      await expect(page.getByTestId("sales-lead-cards")).toBeVisible();
      await expect(page.getByRole("button", { name: "上一页", exact: true })).toBeEnabled();
      await mode(page, "列表").click();
      expect(await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")))).toEqual(ids);
      const name = await rows(page).first().getByRole("heading").innerText();
      const search = page.getByLabel("搜索线索");
      await search.fill(name);
      await expect(rows(page)).toHaveCount(1);
      await mode(page, "卡片").click();
      await expect(search).toHaveValue(name);
      await page.reload();
      await expect(mode(page, "卡片")).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "我的线索" }).click();
      await expect(mode(page, "卡片")).toHaveAttribute("aria-pressed", "true");
      const pageResponse = page.waitForResponse((response) =>
        response.url().endsWith("/rpc/get_sales_lead_page") && response.request().method() === "POST");
      await page.goto(path);
      const response = await pageResponse;
      expect(response.ok()).toBe(true);
      const batch = await response.json() as SalesLeadPageData;
      expect(batch.items.length).toBeGreaterThan(1);
      for (const item of batch.items) {
        expect(item.contacts_visible).toBe(role === "administrator");
        if (role === "salesman") {
          expect(item).toMatchObject({
            email: null, phone: null, whatsapp: null, website_url: null, public_contact: null, community_url: null,
            source_url: null, source_notes: null, customer_profile: null, target_customer: null, public_pricing: null,
            recommended_approach: null, contact_talking_points: null,
          });
        }
      }
      await mode(page, "列表").click();

      let historyRequests = 0;
      // 行内展开应只使用当前页公开资料；只有打开详情才读取受权限控制的历史。
      page.on("request", (request) => {
        if (request.url().includes("get_sales_lead_detail")) historyRequests++;
      });
      const first = rows(page).first();
      const profile = role === "administrator" ? batch.items[0].customer_profile?.trim() || "未提供" : null;
      if (batch.items[0].customer_profile?.trim()) {
        await expect(first.getByTestId("profile-summary")).toHaveText(batch.items[0].customer_profile.trim());
      } else {
        await expect(first.getByTestId("profile-summary")).toHaveCount(0);
      }
      if (role === "salesman") await expectMaskedPreview(first);
      const info = await expandedArea(page, first, "展开资料");
      if (profile !== null) {
        await expect(info.locator("dl > div").filter({ has: page.locator("dt").getByText("客户画像", { exact: true }) }).locator("dd")).toHaveText(profile);
      } else await expectMaskedPreview(info);
      await expandedArea(page, rows(page).nth(1), "展开资料");
      expect(historyRequests).toBe(0);
      const openDetails = first.getByRole("heading", { level: 3 })
        .getByRole("button", { name: batch.items[0].name, exact: true });
      await expect(openDetails).toHaveAttribute("aria-haspopup", "dialog");
      await expect(first.getByRole("button", { name: "查看详情", exact: true })).toHaveCount(0);
      await openDetails.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      if (profile !== null) {
        await expect(page.getByRole("dialog").locator("dl > div").filter({ has: page.locator("dt").getByText("客户画像", { exact: true }) }).locator("dd")).toHaveText(profile);
      } else await expectMaskedPreview(page.getByRole("dialog"));
      expect(await page.locator("[id]").evaluateAll((nodes) => {
        const ids = nodes.map((node) => node.id); return ids.filter((id, index) => ids.indexOf(id) !== index);
      })).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(openDetails).toBeFocused();

      if (role === "administrator") {
        await page.getByRole("button", { name: "全部认领" }).click();
        const filter = page.getByRole("combobox", { name: "筛选业务员" });
        await filter.click();
        const person = page.getByRole("option").nth(1);
        const personName = await person.innerText();
        await person.click();
        await mode(page, "卡片").click();
        await expect(filter).toContainText(personName);
        await mode(page, "列表").click();
        await expect(filter).toContainText(personName);
      }

      for (const locale of ["zh", "en"] as const) {
        await setTestLocale(page, locale);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(path);
        // 等跟进队列取代加载提示后再核对首屏，避免展开资料时的自动滚动掩盖问题。
        const leadName = rows(page).first().getByRole("heading", { level: 3 }).getByRole("button");
        const searchBox = page.getByRole("searchbox", { name: locale === "zh" ? "搜索线索" : "Search leads", exact: true });
        await expect(page.getByRole("button", { name: locale === "zh" ? /^今日必须跟进/ : /^Due today/ })).toBeVisible();
        await expect(leadName).toBeInViewport();
        await page.screenshot({ path: testInfo.outputPath(`lead-start-${role}-${locale}-1440.png`) });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(searchBox).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: testInfo.outputPath(`lead-start-${role}-${locale}-390.png`) });
        const info = await expandedArea(page, rows(page).first(), locale === "zh" ? "展开资料" : "Show information");
        if (role === "salesman") await expectMaskedPreview(info, locale);
        for (const width of [1440, 1024, 390, 375]) {
          await page.setViewportSize({ width, height: 900 });
          await rows(page).first().scrollIntoViewIfNeeded();
          await checkLayout(page, page.getByTestId("sales-lead-list"));
          await page.screenshot({ path: testInfo.outputPath(`lead-views-${role}-${locale}-${width}.png`) });
          await info.scrollIntoViewIfNeeded();
          await checkLayout(page, info);
        }
      }
    });
  }

  test("long profiles, missing values and source error are readable in both languages", async ({ page }, testInfo) => {
    await loginAs(page, "administrator");
    const profile = "公开客户画像 | ".repeat(250) + "\n结束标识";
    const website = "https://example.com/" + "long-contact-path-".repeat(40);
    // 登录与读取权限仍走本地真实账号，仅替换展示资料以覆盖极端长度。
    await page.route("**/rpc/get_sales_lead_page", async (route) => {
      const response = await route.fetch();
      const data = await response.json() as SalesLeadPageData;
      if (data.items.length) {
        data.items[0].customer_profile = profile;
        data.items[0].website_url = website;
        data.items[0].name = "很长的公开公司名称".repeat(20);
        if (data.items[1]) data.items[1].customer_profile = null;
      }
      data.syncState = { ...data.syncState, last_error: "source_json_missing:2026-09-07" };
      await route.fulfill({ response, json: data });
    });
    for (const locale of ["zh", "en"] as const) {
      await setTestLocale(page, locale);
      await page.goto("/admin/wholesale/leads");
      await expect(page.getByText(locale === "zh" ? "2026-09-07 的来源资料尚未补齐" : "Source information for 2026-09-07 is incomplete", { exact: false })).toBeVisible();
      await expect(rows(page).nth(1)).toBeVisible();
      await expect(rows(page).nth(1).getByTestId("profile-summary")).toHaveCount(0);
      const info = await expandedArea(page, rows(page).first(), locale === "zh" ? "展开资料" : "Show information");
      await expect(info.getByText(profile, { exact: true })).toBeVisible();
      await expect(info.getByText(website, { exact: true })).toBeVisible();
      for (const width of [1440, 1024, 390, 375]) {
        await page.setViewportSize({ width, height: 900 });
        await checkLayout(page, page.getByTestId("sales-lead-list"));
        await rows(page).first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`lead-views-long-${locale}-${width}.png`) });
      }
      await mode(page, locale === "zh" ? "卡片" : "Cards").click();
      await expect(page.getByTestId("sales-lead-cards").getByText(profile, { exact: true })).toBeVisible();
      await checkLayout(page, page.getByTestId("sales-lead-cards"));
      await mode(page, locale === "zh" ? "列表" : "List").click();
    }
  });

  test("blocked storage still allows switching and empty results retain controls", async ({ page }) => {
    await loginAs(page, "salesman");
    await page.addInitScript(() => {
      const get = Storage.prototype.getItem;
      const set = Storage.prototype.setItem;
      // 仅阻断布局偏好，不能同时破坏认证等其他存储键；新测试上下文会回收此替身。
      Storage.prototype.getItem = function (key) {
        if (key === "pt5-sales-leads-view") throw new Error("blocked");
        return get.call(this, key);
      };
      Storage.prototype.setItem = function (key, value) {
        if (key === "pt5-sales-leads-view") throw new Error("blocked");
        return set.call(this, key, value);
      };
    });
    await page.goto("/salesman/wholesale/leads");
    await mode(page, "卡片").click();
    await expect(mode(page, "卡片")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(mode(page, "列表")).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("搜索线索").fill("没有匹配的线索-views-test");
    await expect(rows(page)).toHaveCount(0);
    await mode(page, "卡片").click();
    await expect(page.getByLabel("搜索线索")).toHaveValue("没有匹配的线索-views-test");
  });
});
