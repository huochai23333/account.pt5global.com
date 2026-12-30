import { expect, test } from "@playwright/test";

import { loginAs, setTestLocale } from "./helpers/auth";

for (const role of ["administrator", "salesman"] as const) {
  test(`${role} wholesale navigation starts with leads, customers and orders`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await loginAs(page, role);
    const workspace = role === "administrator" ? "admin" : role;
    const prefix = `/${workspace}/wholesale/`;
    const expected = [
      "leads", "customers", "orders", "inventory-orders", "credit", "logistics", "vip", "referrals",
      "settlement-releases", "commission",
      ...(role === "administrator" ? ["people", "team"] : []),
    ];

    for (const locale of ["zh", "en"] as const) {
      await setTestLocale(page, locale);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${prefix}leads`);
      const aside = page.locator("aside").first();
      // 桌面按工作任务分区，各项直接可点；短菜单和无权限分区不占额外位置。
      const sectionLabels = locale === "zh"
        ? ["客户与订单", "财务结算", "文档", "团队与设置"]
        : ["Customers & orders", "Finance", "Documents", "Team & settings"];
      await expect(aside.locator("nav h3")).toHaveText(role === "administrator" ? sectionLabels : sectionLabels.slice(0, 3));
      await expect(aside.getByText(locale === "zh" ? "批发业务" : "Wholesale Business", { exact: true })).toHaveCount(0);
      await expect(aside.getByRole("button", { name: locale === "zh" ? "批发业务" : "Wholesale Business", exact: true })).toHaveCount(0);

      const desktopLinks = aside.locator(`a[href^="${prefix}"]`);
      const firstLinks = await aside.locator("nav a").evaluateAll((nodes) =>
        nodes.slice(0, 6).map((node) => node.getAttribute("href")?.split("/").pop()),
      );
      expect(firstLinks).toEqual([
        "home", "mail", ...(role === "administrator" ? ["reviews"] : []),
        "leads", "customers", "orders", ...(role === "salesman" ? ["inventory-orders"] : []),
      ]);
      await expect(desktopLinks).toHaveCount(expected.length);
      await expect(aside.locator(`nav a[href="/${workspace}/settings"]`)).toHaveCount(1);
      await expect(desktopLinks.first()).toBeVisible();
      await expect(desktopLinks.last()).toBeVisible();
      expect(await desktopLinks.evaluateAll((links) => links.map((link) => link.getAttribute("href")?.split("/").pop()))).toEqual(expected);
      await expect(desktopLinks.nth(0)).toHaveText(locale === "zh" ? "线索" : "Leads");
      await expect(desktopLinks.nth(1)).toHaveText(locale === "zh" ? "客户管理" : "Customer Management");
      await expect(desktopLinks.nth(2)).toHaveText(locale === "zh" ? "批发订单" : "Wholesale Orders");
      await expect(desktopLinks.nth(4)).toHaveText(locale === "zh" ? "授信额度" : "Credit facility");
      // 使用测试实例目录保存证据；角色/语言文件名区分同一次场景里的多张截图。
      await page.screenshot({ path: testInfo.outputPath(`wholesale-nav-${role}-${locale}-1440.png`) });

      // 实际点击前三项，保证只是调整位置，没有改变链接对应的页面。
      for (const section of expected.slice(0, 3)) {
        await aside.locator(`a[href="${prefix}${section}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${prefix}${section}$`));
      }

      await page.setViewportSize({ width: 375, height: 812 });
      const header = page.locator("header").first();
      const menu = header.getByRole("button", { name: locale === "zh" ? "批发业务 / 批发订单" : "Wholesale Business / Wholesale Orders", exact: true });
      await expect(menu.getByText(locale === "zh" ? "批发订单" : "Wholesale Orders", { exact: true })).toBeVisible();
      expect(await menu.locator("span").evaluateAll((labels) =>
        labels.every((label) => label.scrollWidth <= label.clientWidth + 1),
      )).toBe(true);
      await menu.click();
      const mobileLinks = header.locator(`nav[aria-hidden="false"] a[href^="${prefix}"]`);
      await expect(mobileLinks).toHaveCount(expected.length);
      await expect(mobileLinks.nth(4)).toHaveText(locale === "zh" ? "授信额度" : "Credit facility");
      await expect(header.locator(`nav[aria-hidden="false"] a[href="/${workspace}/settings"]`)).toHaveCount(1);
      expect(await mobileLinks.evaluateAll((links) => links.map((link) => link.getAttribute("href")?.split("/").pop()))).toEqual(expected);
      await mobileLinks.nth(2).scrollIntoViewIfNeeded();
      for (const index of [0, 1, 2]) await expect(mobileLinks.nth(index)).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      expect(await mobileLinks.evaluateAll((links) => links.every((link) => link.clientWidth >= 100 && link.scrollWidth <= link.clientWidth + 1))).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`wholesale-nav-${role}-${locale}-375.png`) });
      await mobileLinks.first().click();
      await expect(page).toHaveURL(new RegExp(`${prefix}leads$`));
    }
  });
}

test("已移除的订单认领地址和导入接口不再提供操作入口", async ({ page }) => {
  await loginAs(page, "administrator");

  await page.goto("/admin/wholesale/order-claims");
  await expect(page.getByText("你访问的页面不存在")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/wholesale\/order-claims$/);

  // 此处只核对已移除接口的HTTP合同；数据库无新增记录需要另作独立业务核对，不能从404推断。
  const importResponse = await page.request.post("/api/wholesale/1688-orders", {
    data: { rows: [{ external_order_number: "REMOVED-IMPORT" }] },
  });
  expect(importResponse.status()).toBe(404);
});
