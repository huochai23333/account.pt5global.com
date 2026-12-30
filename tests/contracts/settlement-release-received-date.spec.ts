import { expect, test, type Page } from "@playwright/test";
import { expectDateControlValue, fillDateControl, openDateControl } from "../e2e/helpers/date-control";
import { chooseSelectOption, expectSelectValue } from "../e2e/helpers/select-control";
import { compileSalesLeadScreen } from "./helpers/compile-sales-lead-screen";

let screen: Awaited<ReturnType<typeof compileSalesLeadScreen>>;
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  screen = await compileSalesLeadScreen(info.outputPath("fixture"), "settlement-release-received-screen.tsx");
});

async function openPayments(page: Page, locale: string, scenario: "list" | "publication" = "list") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.route("**/*", (route) => {
    errors.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.setContent(`<!doctype html><html lang="${locale}"><meta charset="utf-8"><main id="screen" data-scenario="${scenario}"></main></html>`);
  await page.addStyleTag({ content: screen.css });
  // 在没有 Next 服务的浏览器文档中，路由模块读取的构建开关均未启用。
  await page.addScriptTag({ content: "window.process = { env: {} };" });
  await page.addScriptTag({ content: screen.js });
  const rows = page.locator('[data-testid^="wholesale-settlement-release-row-"]');
  await expect.poll(async () => errors.length ? errors : await rows.count()).toBe(20);
  const cards = page.locator('[data-slot="metric-card"]');
  await expect(cards).toHaveCount(3);
  const summary = await cards.allTextContents();
  const row = (id: string) => page.getByTestId("wholesale-settlement-release-row-" + id);
  const expectRows = async (...ids: string[]) => {
    await expect(rows).toHaveCount(ids.length);
    for (const id of ids) await expect(row(id)).toBeVisible();
    expect(await cards.allTextContents()).toEqual(summary);
  };
  return {
    row, rows, errors, expectRows,
    from: page.getByTestId("settlement-received-from"),
    to: page.getByTestId("settlement-received-to"),
    clear: page.getByRole("button", { name: locale === "zh" ? "清空筛选" : /Clear filter/ }),
    search: page.getByRole("searchbox"),
    status: page.getByRole("combobox", { name: locale === "zh" ? "处理状态" : "Processing status" }),
  };
}

for (const locale of ["zh", "en"]) {
  for (const width of [390, 1440]) {
    test(`发布收款只列注册客户及手建客户，仍可填写临时名称 · ${locale} ${width}`, async ({ page }, info) => {
      test.setTimeout(45_000);
      await page.setViewportSize({ width, height: 920 });
      const zh = locale === "zh";
      const { errors } = await openPayments(page, locale, "publication");
      // 只点击页面标题中的发布入口，避开 Portal 弹窗内同名的实际提交按钮。
      const screenRoot = page.locator("#screen");
      const open = screenRoot.getByRole("button", { name: zh ? "发布收款" : "Post payment", exact: true });
      await open.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(screenRoot).toHaveAttribute("data-refreshes", "1");
      const select = dialog.getByRole("combobox", { name: zh ? "选择客户" : "Select customer" });
      const name = dialog.locator('input[name="customer_name"]');
      await expectSelectValue(select, "");
      await expect(name).toBeEnabled();
      await expect(name).toHaveAttribute("required", "");
      await name.fill("Temporary Payer");
      await select.click();
      // Portal 不在弹窗内部。按完整档案 ID 集合核验，排除员工、缺失角色与没有资料的注册账号。
      const options = page.getByRole("option");
      const expected = ["", "iris", "orchid", "berry", "no-profile", "manual", "record-buyer"];
      await expect(options).toHaveCount(expected.length);
      expect(await options.evaluateAll((items) => items.map((item) => item.getAttribute("data-value")).sort()))
        .toEqual(expected.sort());
      await page.screenshot({ path: info.outputPath("publication-customers.png"), animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(options).toHaveCount(0);
      for (const [id, label] of [["record-buyer", "Account buyer"], ["manual", "Manual Studio"]]) {
        await chooseSelectOption(select, { value: id });
        await expect(name).toBeDisabled();
        await expect(name).toHaveValue(label);
      }
      await chooseSelectOption(select, { value: "" });
      await expect(name).toBeEnabled();
      await expect(name).toHaveValue("");
      await name.fill("Another Payer");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await open.click();
      await expect(screenRoot).toHaveAttribute("data-refreshes", "2");
      await expectSelectValue(select, "");
      await expect(name).toHaveValue("");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test(`结汇发布按客户当前业务员搜索，排除代办及重名误匹配 · ${locale} ${width}`, async ({ page }, info) => {
      test.setTimeout(45_000);
      await page.setViewportSize({ width, height: 920 });
      const zh = locale === "zh";
      const { row, rows, errors, expectRows, from, clear, search, status } = await openPayments(page, locale);
      await expect(search).toHaveAttribute("placeholder", zh ? /业务员/ : /sales rep/i);
      await search.fill("赵瑜");
      await expectRows("first", "allocated");
      for (const id of ["first", "allocated"]) {
        await expect(row(id)).toContainText(zh ? "业务员 · 赵瑜" : "Sales rep · 赵瑜");
      }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("sales-rep.png"), animations: "disabled" });
      await fillDateControl(from, "2025-12-31");
      await expectRows("first");
      await chooseSelectOption(status, { value: "allocated" });
      await expectRows();
      await fillDateControl(from, "2025-12-30");
      await expectRows("allocated");
      await clear.click();
      await expectDateControlValue(from, "");
      await expect(search).toHaveValue("");
      await expectSelectValue(status, "all");
      await expect(rows).toHaveCount(20);

      // 姓名完整命中时，Emily 给其他人客户做的分配不能混入。历史订单业务员也不代表当前归属。
      await search.fill("  EMILY   hunt  ");
      await expectRows("by-name", "by-alias");
      await expect(row("by-alias")).toContainText(zh
        ? "业务员 · Emily Hunt（按客户名称匹配）"
        : "Sales rep · Emily Hunt (matched by customer name)");
      const allFields = page.getByRole("button", { name: zh ? "搜索全部字段" : "Search all fields" });
      await allFields.click();
      await expectRows("by-name", "by-alias", "allocated");
      await page.getByRole("button", { name: zh ? "仅查名下客户" : /Only this rep/ }).click();
      await expectRows("by-name", "by-alias");
      await allFields.click();
      await expectRows("by-name", "by-alias", "allocated");
      await search.fill("赵瑜");
      await expectRows("first", "allocated");
      await search.fill("Emily Hunt");
      await expectRows("by-name", "by-alias");
      await search.fill("Jacob Ross");
      await expectRows();
      await allFields.click();
      await expectRows("no-profile");
      await search.fill("Bluebird");
      await expectRows("allocated", "by-alias", "no-profile", "no-customer");
      for (const id of ["no-profile", "no-customer"]) {
        await expect(row(id)).not.toContainText(/业务员|Sales rep|missing-profile/);
      }
      await search.fill("赵");
      await expectRows("first", "allocated");
      // 原有客户名、订单号、备注、发布人搜索继续生效。两个客户共用的别名仍可搜到收款，但不推断归属。
      await search.fill("Beta");
      await expectRows("first");
      await search.fill("ORD-8861");
      await expectRows("allocated");
      await search.fill("memo-240");
      await expectRows("first");
      await search.fill("Mia Lane");
      await expectRows("ambiguous");
      await expect(row("ambiguous")).not.toContainText(/赵瑜|Emily Hunt/);
      await clear.click();
      await expect(clear).toBeDisabled();
      expect(errors).toEqual([]);
    });

    test(`结汇发布按收款日期筛选，保持全局统计 · ${locale} ${width}`, async ({ page }, info) => {
      test.setTimeout(45_000);
      await page.setViewportSize({ width, height: 920 });
      const zh = locale === "zh";
      const { rows, errors, expectRows, from, to, clear, search, status } = await openPayments(page, locale);
      await expect(clear).toBeDisabled();
      await expect(from).toHaveAccessibleName(zh ? "收款开始日期" : /Received from/i);
      await expect(to).toHaveAccessibleName(zh ? "收款结束日期" : /Received through/i);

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
