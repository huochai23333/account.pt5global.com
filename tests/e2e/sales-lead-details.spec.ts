import { expect, test, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

import type { SalesLeadDetail } from "../../lib/sales-leads-types";
import { readDisposablePostgresTarget } from "../test-support/disposable-fixture";
import { loginAs, setTestLocale } from "./helpers/auth";

const previewFields = {
  primary_source_lead_id: "线索编号",
  latest_source_date: "线索日期",
  category: "类型",
  country: "国家或地区",
  region_timezone: "所在地区与时区",
} as const;
const protectedFields = {
  email: "邮箱",
  phone: "电话",
  whatsapp: "WhatsApp",
  website_url: "网站",
  public_contact: "公开联系方式",
  community_url: "社群入口",
  target_customer: "目标客户",
  public_pricing: "公开收费与门槛",
  recommended_approach: "建议联系方法",
  customer_profile: "客户画像",
  contact_talking_points: "联系话术",
  source_url: "资料来源",
  source_notes: "注意事项",
} as const;
const publicFields = { ...previewFields, ...protectedFields };

async function expectChannelPreview(container: Locator, detail: SalesLeadDetail) {
  const channels = detail.lead.contact_channels;
  expect(channels.length).toBeGreaterThan(0);
  await expect(container.locator("li")).toHaveText(channels.map((channel) => protectedFields[channel]));
  await expect(container.getByText("认领后可查看联系方式", { exact: true })).toBeVisible();
  await expect(container.locator("a[href]")).toHaveCount(0);
  for (const label of Object.values(protectedFields)) await expect(field(container, label)).toHaveCount(0);
}

function field(container: Locator, label: string) {
  return container
    .locator("dl > div")
    .filter({ has: container.page().locator("dt").getByText(label, { exact: true }) })
    .locator("dd");
}

function fieldText(key: string, value: string | null) {
  const text = value?.trim();
  if (key === "email" && text) {
    if (/^(joblink@maine\.gov|labor\.vjl@vermont\.gov|dershelpdesk@azdes\.gov)$/i.test(text)) {
      return "门户服务邮箱，请核实承办方联系人 · " + text;
    }
    if (/@(?:[\w-]+\.)?example\.(?:com|net|org)$|@[^@]+\.(?:png|css|jpg|webp|gif)$/i.test(text)) {
      return "联系方式无效 · " + text;
    }
  }
  return text || "未提供";
}

async function openFirstDetail(page: Page) {
  const heading = page.getByTestId("sales-lead-list").getByRole("heading", { level: 3 }).first();
  const name = heading.getByRole("button");
  await expect(name).toHaveAttribute("aria-haspopup", "dialog");
  await expect(name).toHaveAttribute("title", /^(查看详情|View details)$/);
  // 先监听再点击，避免快速响应已经返回后才开始等待；这里只比较页面请求返回值。
  const response = page.waitForResponse((item) =>
    item.url().endsWith("/rpc/get_sales_lead_detail") &&
    item.request().method() === "POST",
  );
  await name.click();
  const result = await response;
  expect(result.ok()).toBe(true);
  return await result.json() as SalesLeadDetail;
}

async function checkLayout(page: Page, container: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const issues = await container
    .locator("dd, dt, a, p, button, h3, h4")
    .evaluateAll((elements) => elements
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const squeezed =
          (element.textContent?.trim().length ?? 0) >= 4 &&
          rect.width < 18 && rect.height > 54;
        return squeezed ||
          element.scrollWidth > element.clientWidth + 2 &&
          getComputedStyle(element).display !== "inline";
      })
      .map((element) => element.tagName + ": " + element.textContent?.slice(0, 60)),
    );
  expect(issues).toEqual([]);
}

test.describe("sales lead complete details", () => {
  test.beforeEach(({ baseURL }) => {
    // 列表和详情读取都会释放过期认领，必须先确认专属项目；原Auth接线仍须另审。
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
  test.setTimeout(120_000);
  for (const role of ["administrator", "salesman"] as const) {
    test(`${role} sees only permitted hall fields in the response, card and dialog`, async ({ page }, testInfo) => {
      await loginAs(page, role);
      await page.goto(`/${role === "administrator" ? "admin" : role}/wholesale/leads`);
      // 此用例继续专门验证完整卡片，列表和展开资料在双视图用例中验收。
      await page.getByRole("button", { name: "卡片", exact: true }).click();
      const detail = await openFirstDetail(page);
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: detail.lead.name, exact: true })).toBeVisible();
      // 逐字段与本次页面请求的响应比较；这不能替代独立数据库核对，空值也须明确提示。
      expect(detail.lead.status).toBe("hall");
      expect(detail.lead.contacts_visible).toBe(role === "administrator");
      if (role === "salesman") {
        for (const key of Object.keys(protectedFields) as (keyof typeof protectedFields)[]) {
          expect(detail.lead[key], key).toBeNull();
        }
        expect(detail.contacts).toEqual([]);
        expect(detail.assignments).toEqual([]);
        await expectChannelPreview(dialog, detail);
        await expect(dialog.getByRole("heading", { name: /认领记录|联系记录|来源与提醒|合作建议/ })).toHaveCount(0);
      }
      for (const [key, label] of Object.entries(role === "administrator" ? publicFields : previewFields)) {
        const value = detail.lead[key as keyof typeof publicFields];
        await expect(field(dialog, label)).toHaveText(fieldText(key, value));
      }
      await expect(field(dialog, "联系优先级")).toContainText(detail.lead.priority);
      await expect(field(dialog, "今日联系建议")).toHaveText(detail.lead.contact_today ? "建议今天联系" : "按计划联系");
      for (const width of [1440, 390, 375]) {
        await page.setViewportSize({ width, height: 900 });
        await checkLayout(page, dialog);
        await dialog.getByRole("heading", { name: "基本资料" }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`lead-details-${role}-${width}-top.png`) });
        const source = role === "administrator" ? field(dialog, "注意事项") : dialog.getByText("认领后可查看联系方式", { exact: true });
        await source.scrollIntoViewIfNeeded();
        await expect(source).toBeInViewport();
        await page.screenshot({ path: testInfo.outputPath(`lead-details-${role}-${width}-source.png`) });
        const bottom = dialog.getByRole("heading", { name: role === "administrator" ? "认领记录" : "跟进进度" });
        await bottom.scrollIntoViewIfNeeded();
        await expect(bottom).toBeInViewport();
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      const card = page.getByTestId("sales-lead-list").locator("article").first();
      if (role === "administrator") {
        for (const key of ["email", "phone", "whatsapp", "website_url", "public_contact", "community_url"] as const) {
          await expect(field(card, publicFields[key])).toHaveText(fieldText(key, detail.lead[key]));
        }
      } else {
        await expectChannelPreview(card, detail);
      }
      await checkLayout(page, card);
      await page.screenshot({ path: testInfo.outputPath(`lead-list-${role}-375.png`), fullPage: true });
    });
  }

  test("scraped filenames and portal addresses stay visible without a send link", async ({ page }) => {
    await loginAs(page, "administrator");
    let address = "logo@2x.png";
    await page.route("**/rpc/get_sales_lead_detail", async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      const data = await response.json() as SalesLeadDetail;
      data.lead.email = address;
      await route.fulfill({ response, json: data });
    });
    for (const locale of ["zh", "en"] as const) {
      await setTestLocale(page, locale);
      for (const [sample, zh, en] of [
        ["logo@2x.png", "联系方式无效", "Invalid contact"],
        ["labor.vjl@vermont.gov", "门户服务邮箱，请核实承办方联系人", "Portal support address. Verify the provider's contact."],
      ]) {
        address = sample;
        await page.goto("/admin/wholesale/leads");
        await openFirstDetail(page);
        const email = field(page.getByRole("dialog"), locale === "zh" ? "邮箱" : "Email");
        await expect(email).toHaveText((locale === "zh" ? zh : en) + " · " + sample);
        await expect(email.locator("a")).toHaveCount(0);
        await page.keyboard.press("Escape");
      }
    }
  });

  test("long mixed contacts remain readable in both languages and unsafe addresses are plain text", async ({ page }, testInfo) => {
    await loginAs(page, "administrator");
    const longUrl = `https://example.com/community/${"contact-team-".repeat(25)}`;
    // 使用真实账号和真实读取权限，仅替换浏览器响应里的展示内容，不修改共享数据库。
    await page.route("**/rpc/get_sales_lead_detail", async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      const data = await response.json() as SalesLeadDetail;
      Object.assign(data.lead, {
        community_url: longUrl, whatsapp: "+1 (202) 555-0123", email: null,
        website_url: "javascript:alert(1)", public_contact: `联系团队：${longUrl}\n备用入口：https://example.org/contact`,
        source_notes: "先确认服务范围。\n" + "公开信息需在联系前核实。".repeat(60),
        contact_talking_points: "第一步：介绍业务。\n第二步：确认客户需求。\n第三步：约定后续联系。",
      });
      await route.fulfill({ response, json: data });
    });
    for (const locale of ["zh", "en"] as const) {
      await setTestLocale(page, locale);
      await page.goto("/admin/wholesale/leads");
      await openFirstDetail(page);
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator('a[href="javascript:alert(1)"]')).toHaveCount(0);
      await expect(dialog.getByText("javascript:alert(1)", { exact: true })).toHaveCount(1);
      await expect(dialog.locator('a[href="https://wa.me/12025550123"]')).toHaveCount(1);
      await expect(dialog.locator(`a[href="${longUrl}"]`)).toHaveCount(2);
      await expect(field(dialog, locale === "zh" ? "邮箱" : "Email")).toHaveText(locale === "zh" ? "未提供" : "Not provided");
      for (const width of [1440, 390, 375]) {
        await page.setViewportSize({ width, height: 900 });
        await checkLayout(page, dialog);
        const source = field(dialog, locale === "zh" ? "注意事项" : "Things to know");
        await field(dialog, locale === "zh" ? "公开联系方式" : "Public contact details").scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`lead-details-contacts-${locale}-${width}.png`) });
        await source.scrollIntoViewIfNeeded();
        await expect(source).toBeInViewport();
        await page.screenshot({ path: testInfo.outputPath(`lead-details-long-${locale}-${width}.png`) });
      }
      await page.keyboard.press("Escape");
    }
  });
});
