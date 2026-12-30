import { test } from "@playwright/test";
import { InventoryOrderFixture } from "../test-support/inventory-order-fixture";
import { runLocalSupabaseSql } from "./helpers/local-supabase";
import {
  createOrderFromAdmin,
  maintainAsSalesmanAndCheckManager,
} from "./helpers/inventory-order-pages";
import {
  viewCreditEntryAsClient,
  viewCreditEntryAsFinance,
} from "./helpers/inventory-credit-pages";
import { viewInventoryOnMobile } from "./helpers/inventory-order-read-pages";

test.describe("库存订单与授信入口", () => {
  // 每个角色用独立浏览器上下文，串联前一步数据库确认的订单。
  test.describe.configure({ mode: "serial" });
  let fixture: InventoryOrderFixture | undefined;

  test.beforeAll(() => {
    fixture = new InventoryOrderFixture(runLocalSupabaseSql);
  });

  test.afterAll(async ({}, testInfo) => {
    const counts = fixture?.cleanup();
    if (counts)
      await testInfo.attach("inventory-cleanup", {
        contentType: "application/json",
        body: JSON.stringify(counts),
      });
  });

  function requireFixture() {
    if (!fixture) throw new Error("专属库存夹具尚未就绪");
    return fixture;
  }

  test("管理员通过页面创建一笔待支付库存订单", async ({ page }) => {
    await createOrderFromAdmin(page, requireFixture());
  });

  test("客户从本人订单进入授信申请", async ({ page }) => {
    await viewCreditEntryAsClient(page, requireFixture());
  });

  test("财务保留库存订单权限，授信审批归入授信工作台", async ({ page }) => {
    await viewCreditEntryAsFinance(page, requireFixture());
  });

  test("业务员可以维护订单和商品但不能直接用信，组长保留订单维护权限", async ({
    browser,
  }) => {
    await maintainAsSalesmanAndCheckManager(browser, requireFixture());
  });

  test("客户移动端没有订单或附件写入口且排版不溢出", async ({ page }) => {
    await viewInventoryOnMobile(page);
  });
});
