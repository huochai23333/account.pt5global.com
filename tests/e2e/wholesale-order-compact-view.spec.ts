import { expect, test } from "@playwright/test";

import { loginAs } from "./helpers/auth";

test("批发订单默认常用列并可切换到完整字段", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, "administrator");
  await page.goto("/admin/wholesale/orders");

  // 切换前后用可见表头和操作入口核对真实渲染结果。
  await expect(page.getByRole("columnheader")).toHaveCount(6);
  const firstRow = page.getByTestId(/^wholesale-order-row-/).first();
  const firstCell = firstRow.getByRole("cell").first();
  const details = firstCell.getByRole("button", { name: / · 查看详情$/ });
  await expect(details).toBeVisible();
  await expect(firstCell.getByRole("button", { name: "修改订单" })).toBeVisible();
  await expect(page.getByRole("button", { name: "生成当前范围评估" })).toBeHidden();
  await details.click();
  await expect(page.getByRole("dialog", { name: /^订单 / })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details).toBeFocused();
  await page.getByRole("button", { name: "查看全部字段" }).click();
  await expect(page.getByRole("button", { name: "显示常用字段" })).toBeVisible();
  // 完整表包含六项内部费用；展示列调整时同步核对表头定义，当前管理员视图共 27 列。
  await expect(page.getByRole("columnheader")).toHaveCount(27);
  await expect(page.getByRole("button", { name: "管理附件" }).first()).toBeVisible();
  await expect(firstCell).toHaveCSS("position", "sticky");
  await page.getByRole("columnheader").last().scrollIntoViewIfNeeded();
  await expect(details).toBeInViewport();
  await expect(firstCell.getByRole("button", { name: "修改订单" })).toBeInViewport();

  // 本地种子单号包含上海时区的当前月份，避免跨月后回归用例误查旧单号。
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit" })
    .format(new Date()).replace("-", "");
  const search = page.getByLabel("搜索订单");
  await search.fill(`WH-LOCAL-${month}-002`);
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "退出全历史查询" })).toHaveCount(0);
  await page.getByRole("button", { name: "跨日期查此单号" }).click();
  await expect(page.locator('[data-testid^="wholesale-order-row-"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "管理附件" })).toBeVisible();
  await expect(page.getByText("全历史精确查单")).toBeVisible();
  await page.getByRole("button", { name: "退出全历史查询" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.getByText("全历史精确查单")).toHaveCount(0);
});
