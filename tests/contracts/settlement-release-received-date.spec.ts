import { expect, test, type Page } from "@playwright/test";
import { expectDateControlValue, fillDateControl, openDateControl } from "../e2e/helpers/date-control";
import { chooseSelectOption, expectSelectValue } from "../e2e/helpers/select-control";
import { compileSalesLeadScreen } from "./helpers/compile-sales-lead-screen";

let screen: Awaited<ReturnType<typeof compileSalesLeadScreen>>;
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  screen = await compileSalesLeadScreen(info.outputPath("fixture"), "settlement-release-received-screen.tsx");
});

async function openPayments(page: Page, locale: string) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.route("**/*", (route) => {
    errors.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.setContent(`<!doctype html><html lang="${locale}"><meta charset="utf-8"><main id="screen"></main></html>`);
  await page.addStyleTag({ content: screen.css });
  // 在没有 Next 服务的浏览器文档中，路由模块读取的构建开关均未启用。
  await page.addScriptTag({ content: "window.process = { env: {} };" });
  await page.addScriptTag({ content: screen.js });
  const rows = page.locator('[data-testid^="wholesale-settlement-release-row-"]');
  await expect.poll(async () => errors.length ? errors : await rows.count()).toBe(20);
  return { rows, errors };
}

for (const locale of ["zh", "en"]) {
  for (const width of [390, 1440]) {
    test(`结汇发布按收款日期筛选，保持全局统计 · ${locale} ${width}`, async ({ page }, info) => {
      test.setTimeout(45_000);
      await page.setViewportSize({ width, height: 920 });
      const zh = locale === "zh";
      const { rows, errors } = await openPayments(page, locale);
      const from = page.getByTestId("settlement-received-from");
      const to = page.getByTestId("settlement-received-to");
      const clear = page.getByRole("button", { name: zh ? "清空筛选" : /Clear filter/ });
      const search = page.getByRole("searchbox");
      const status = page.getByRole("combobox", { name: zh ? "处理状态" : "Processing status" });
      const cards = page.locator('[data-slot="metric-card"]');
      await expect(cards).toHaveCount(3);
      const summary = await cards.allTextContents();
      await expect(clear).toBeDisabled();
      await expect(from).toHaveAccessibleName(zh ? "收款开始日期" : /Received from/i);
      await expect(to).toHaveAccessibleName(zh ? "收款结束日期" : /Received through/i);
      const expectRows = async (...ids: string[]) => {
        await expect(rows).toHaveCount(ids.length);
        for (const id of ids) await expect(page.getByTestId("wholesale-settlement-release-row-" + id)).toBeVisible();
        expect(await cards.allTextContents()).toEqual(summary);
      };

      // 仍有两页时修改日期，验证主动回到第一页，不能只靠末页越界自动修正。
      await page.getByRole("button", { name: zh ? "下一页" : "Next", exact: true }).click();
      await expectRows("before-16", "before-17");
      await fillDateControl(from, "2025-12-30");
      await expect(rows).toHaveCount(20);
      await fillDateControl(from, "2025-12-31");
      await expectRows("after", "last", "cancelled", "first");
      await fillDateControl(to, "2027-02-02");
      await openDateControl(to, zh ? /打开日期选择/ : /Open date picker/);
      const calendar = page.locator('[data-slot="date-picker-calendar"]');
      await chooseSelectOption(calendar.getByRole("combobox", { name: zh ? "年份" : "Year" }), { value: "2026" });
      await chooseSelectOption(calendar.getByRole("combobox", { name: zh ? "月份" : "Month" }), { value: "0" });
      await calendar.locator('[data-day="2026-01-01"] button').click();
      await expectDateControlValue(to, "2026-01-01");
      await expectRows("last", "cancelled", "first");
      await expect(page.getByText(zh ? "当前匹配 3 条，共 22 条" : "3 of 22 payments match")).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("cross-year.png"), animations: "disabled" });
      await chooseSelectOption(status, { value: "pending" });
      await expectRows("last", "first");
      await search.fill("alpha");
      await expectRows("last");
      await clear.click();
      await expectDateControlValue(from, "");
      await expectDateControlValue(to, "");
      await expectSelectValue(status, "all");
      await expect(search).toHaveValue("");
      await expect(rows).toHaveCount(20);

      await fillDateControl(to, "2025-12-31");
      await expect(rows).toHaveCount(19);
      await fillDateControl(from, "2025-12-31");
      await expectRows("first");
      await fillDateControl(from, "2026-01-01");
      await expect(page.getByRole("alert")).toContainText(zh ? "开始日期不能晚于结束日期" : "on or before the end date");
      await expect(to).toHaveAttribute("aria-invalid", "true");
      await expectRows();
      await fillDateControl(to, "2026-01-01");
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expectRows("last", "cancelled");
      await fillDateControl(to, "2026-01-04");
      await fillDateControl(from, "2026-01-03");
      await expectRows();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await clear.click();
      await expect(clear).toBeDisabled();
      await expect(rows).toHaveCount(20);
      expect(errors).toEqual([]);
    });
  }
}
