import { expect, type Page } from "@playwright/test";
import { expectNotForbiddenPage, loginAs } from "./auth";
import type { InventoryOrderFixture } from "../../test-support/inventory-order-fixture";
import {
  inventoryOrderRow,
  orderNumber,
} from "./inventory-order-page-receipts";

export async function viewCreditEntryAsClient(
  page: Page,
  fixture: InventoryOrderFixture,
) {
  await loginAs(page, "client");
  await page.goto("/client/wholesale/inventory-orders");
  await expectNotForbiddenPage(page);

  await expect(page.getByRole("button", { name: "创建库存订单" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "全额实付" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "作废" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "修改" })).toHaveCount(0);
  await expect(
    page.getByPlaceholder("订单编号、客户、业务员、币种或备注"),
  ).toHaveCount(0);
  await expect(
    page.getByPlaceholder("订单编号、客户、商品、1688链接、币种或备注"),
  ).toBeVisible();
  const orderFilters = page.getByTestId("customer-inventory-order-filters");
  await expect(orderFilters.getByLabel("客户")).toHaveCount(0);
  await expect(orderFilters.getByLabel("业务员")).toHaveCount(0);

  const number = orderNumber(fixture, "application");
  const targetRow = inventoryOrderRow(page, number);
  const credit = targetRow.getByTestId(
    `credit-order-inventory-${fixture.graph("application").orders[0].id}`,
  );
  await expect(credit).toBeVisible();
  await expect(targetRow.getByRole("button", { name: "管理信贷" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^信贷管理/ })).toHaveCount(0);
  await credit.getByRole("button", { name: "申请使用额度" }).click();
  const application = page.getByRole("dialog", { name: "申请使用额度" });
  await expect(application).toContainText(number);
  await expect(application).toContainText("订单总额");
  await expect(application).toContainText("350");
  await application.getByRole("button", { name: "取消", exact: true }).click();
  await expect(application).toHaveCount(0);
}

export async function viewCreditEntryAsFinance(
  page: Page,
  fixture: InventoryOrderFixture,
) {
  await loginAs(page, "finance");
  await page.goto("/finance/wholesale/inventory-orders");
  await expectNotForbiddenPage(page);
  await expect(
    page.getByRole("button", { name: "创建库存订单" }),
  ).toBeVisible();
  const row = inventoryOrderRow(page, orderNumber(fixture, "application"));
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: /管理信贷|申请使用额度/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^信贷管理/ })).toHaveCount(0);
  await page.goto("/finance/wholesale/credit");
  await expectNotForbiddenPage(page);
  await expect(page).toHaveURL(/\/finance\/wholesale\/credit$/);
}
