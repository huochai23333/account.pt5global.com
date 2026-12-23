import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import {
  expectForbiddenPage,
  expectNotForbiddenPage,
  expectWorkspaceShell,
  loginAs,
} from "./helpers/auth";
import { getRegressionAccount } from "./helpers/accounts";
import { readLocalEnvValue } from "./helpers/local-supabase-admin";
import { getWholesaleReferralCommissionRows } from "@/lib/wholesale-referral-commissions";
import { prepareCurrentExchangeRateFixture } from "./helpers/current-exchange-rate-fixture";

test("财务和管理员看到的推荐佣金与数据库一致，刷新后仍一致", async ({ page }) => {
  const supabaseUrl = readLocalEnvValue("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = readLocalEnvValue("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  test.skip(!supabaseUrl || !anonKey || !/^http:\/\/(?:127\.0\.0\.1|localhost)(?::|\/)/i.test(supabaseUrl), "需要本地数据库核对推荐佣金。");
  if (!supabaseUrl || !anonKey) return;

  const cleanupRate = await prepareCurrentExchangeRateFixture();
  try {
  for (const role of ["finance", "administrator"] as const) {
    // 佣金函数按当前账号权限计算，独立查询也必须使用与页面相同的身份。
    const db = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const account = getRegressionAccount(role);
    const { error } = await db.auth.signInWithPassword({ email: account.email, password: account.password });
    expect(error).toBeNull();
    const rows = await getWholesaleReferralCommissionRows(db);
    expect(rows.length).toBeGreaterThan(0);
    await loginAs(page, role);
    await page.goto(`/${role === "administrator" ? "admin" : role}/wholesale/commission?board=referrals`);
    const totalCard = page.locator('[data-slot="metric-card"]').filter({ hasText: "佣金合计" });
    const countCard = page.locator('[data-slot="metric-card"]').filter({ hasText: "月度记录" });
    async function verifyMonths() {
      await expect(totalCard).toHaveCount(0);
      await expect(countCard).toHaveCount(0);
      for (const month of new Set(rows.map((row) => row.monthKey))) {
        const monthly = rows.filter((row) => row.monthKey === month);
        const total = monthly.reduce((sum, row) => sum + (row.amount ?? 0), 0);
        const amount = monthly.some((row) => row.amount === null)
          ? "暂无法计算"
          : new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" }).format(total);
        await page.getByRole("combobox", { name: "佣金归属月" }).click();
        await page.getByRole("option", { name: month, exact: true }).click();
        await expect(totalCard).toContainText(amount);
        await expect(countCard).toContainText(String(monthly.length));
        await expect(page.getByRole("cell", { name: month, exact: true }).first()).toBeVisible();
      }
    }
    await verifyMonths();
    await page.reload();
    await verifyMonths();
    await page.goto("/auth/sign-out?next=%2Flogin");
    await page.getByRole("button", { name: "退出登录" }).click();
  }
  } finally {
    await cleanupRate();
  }
});

test.describe("finance business access", () => {
  test("finance can open salesman-like wholesale sections", async ({ page }) => {
    await loginAs(page, "finance");

    for (const workspacePath of [
      "/finance/wholesale/orders",
      "/finance/wholesale/settlement-releases",
      "/finance/wholesale/logistics",
      "/finance/wholesale/customers",
      "/finance/wholesale/vip",
      "/finance/wholesale/referrals",
      "/finance/wholesale/commission",
    ]) {
      await page.goto(workspacePath);
      await expectWorkspaceShell(page);
      await expectNotForbiddenPage(page);
    }
  });

  test("finance only sees wholesale business on desktop and mobile", async ({
    page,
  }) => {
    await loginAs(page, "finance");
    await page.goto("/finance/wholesale/orders");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);

    const desktopSidebar = page.locator("aside").first();
    await expect(
      desktopSidebar.getByText("旅游业务", { exact: true }),
    ).toHaveCount(0);
    await expect(
      desktopSidebar.getByText("批发业务", { exact: true }),
    ).toHaveCount(0);
    await expect(
      desktopSidebar.getByRole("link", { name: "公司费用" }),
    ).toBeVisible();
    await expect(
      desktopSidebar.getByRole("link", { name: "批发订单" }),
    ).toBeVisible();
    await expectNoDocumentHorizontalOverflow(page);

    await page.setViewportSize({ height: 844, width: 390 });
    await page.goto("/finance/wholesale/orders");

    const mobileHeader = page.locator("header").first();
    await expect(page.getByRole("heading", { name: "批发订单" })).toBeVisible();
    await mobileHeader
      .getByRole("button", { name: "批发业务 / 批发订单" })
      .click();

    const mobileNav = mobileHeader.locator("nav");
    await expect(
      mobileNav.getByText("旅游业务", { exact: true }),
    ).toHaveCount(0);
    await expect(
      mobileNav.getByText("财务结算", { exact: true }),
    ).toBeVisible();
    await expect(
      mobileNav.getByRole("link", { name: "公司费用" }),
    ).toBeVisible();
    await expectNoDocumentHorizontalOverflow(page);
  });

  test("finance cannot open administrator-only wholesale pages", async ({
    page,
  }) => {
    await loginAs(page, "finance");

    await page.goto("/finance/wholesale/people");

    await expectForbiddenPage(page);
  });

  test("finance cannot open tourism business", async ({ page }) => {
    await loginAs(page, "finance");

    await page.goto("/finance/tourism/commission");

    await expect(
      page.getByRole("heading", { name: "你访问的页面不存在" }),
    ).toBeVisible();
  });
});

async function expectNoDocumentHorizontalOverflow(page: Page) {
  const overflowPixels = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );

  expect(overflowPixels).toBeLessThanOrEqual(2);
}
