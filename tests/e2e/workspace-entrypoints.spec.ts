import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readDisposablePostgresTarget } from "../test-support/disposable-fixture";

import {
  expectForbiddenPage,
  expectNotForbiddenPage,
  expectWorkspaceShell,
  loginAs,
  type RegressionRole,
} from "./helpers/auth";
import {
  expectDateControlValue,
  fillDateControl,
} from "./helpers/date-control";

import { expectWorkspacePageContent } from "./helpers/workspace-page-contracts";

type WorkspaceEntry = {
  paths: readonly string[];
  role: RegressionRole;
};

const workspaceEntries: readonly WorkspaceEntry[] = [
  {
    paths: [
      "/admin/accounts",
      "/admin/announcements",
      "/admin/reviews",
      "/admin/settings",
      "/admin/wholesale/orders",
      "/admin/wholesale/settlement-releases",
      "/admin/wholesale/logistics",
      "/admin/wholesale/customers",
      "/admin/wholesale/people",
      "/admin/wholesale/vip",
      "/admin/wholesale/referrals",
      "/admin/wholesale/commission",
    ],
    role: "administrator",
  },
  {
    paths: [
      "/salesman/wholesale/orders",
      "/salesman/wholesale/settlement-releases",
      "/salesman/wholesale/logistics",
      "/salesman/wholesale/customers",
      "/salesman/wholesale/vip",
      "/salesman/wholesale/referrals",
      "/salesman/wholesale/commission",
    ],
    role: "salesman",
  },
  {
    paths: [
      "/finance/company-expenses",
      "/finance/wholesale/orders",
      "/finance/wholesale/settlement-releases",
      "/finance/wholesale/logistics",
      "/finance/wholesale/customers",
      "/finance/wholesale/commission",
    ],
    role: "finance",
  },
];

test.describe("workspace entrypoint regression", () => {
  test.beforeEach(async ({ baseURL, page }) => {
    // 固定账号和页面查询可能保存阅读记录或释放过期认领，入口巡检也不能落到共享数据。
    readDisposablePostgresTarget({ baseURL, supabaseURL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      mode: process.env.PT5_E2E_FIXTURE_MODE, project: process.env.PT5_E2E_DATABASE_PROJECT,
      container: process.env.PT5_E2E_DATABASE_CONTAINER }, args =>
      execFileSync("docker", args, { encoding: "utf8", timeout: 12000, windowsHide: true }).trim());
    // 本套件验证导航和已有档案；物流页面会自动请求来源，明确阻断外部边界，不伪造同步成功。
    await page.route("**/functions/v1/wholesale-logistics-sync", route => route.fulfill({
      status: 503, contentType: "application/json", body: JSON.stringify({ error: "本地入口检查暂不更新物流来源" }),
    }));
  });

  for (const entry of workspaceEntries) {
    test(`${entry.role} can open key workspace sections`, async ({
      page,
    }, testInfo) => {
      testInfo.setTimeout(entry.role === "administrator" ? 120_000 : 60_000);
      await loginAs(page, entry.role);

      for (const workspacePath of entry.paths) {
        await page.goto(workspacePath);
        await expectWorkspaceShell(page);
        await expectNotForbiddenPage(page);
        await expectWorkspacePageContent(page, workspacePath);
      }
      if (entry.role === "administrator") {
        // 反馈板块已移除，旧书签不能冒充一个可用的工作台入口。
        const previous = await page.request.get("/admin/feedback", { maxRedirects: 0 });
        expect(previous.status()).toBe(404);
      }
    });
  }

  test("desktop wholesale sections remain available after navigation", async ({
    page,
  }) => {
    await loginAs(page, "administrator");
    await page.goto("/admin/wholesale/orders");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);

    const sidebar = page.locator("aside").first();
    const wholesaleGroupLabel = sidebar.getByText("批发业务", { exact: true });
    const wholesaleOrdersLink = sidebar.getByRole("link", {
      name: "批发订单",
    });

    await expect(wholesaleGroupLabel).toHaveCount(0);
    await expect(sidebar.getByRole("button", { name: "批发业务" })).toHaveCount(0);
    await expect(wholesaleOrdersLink).toBeVisible();
    await page.goto("/admin/home");
    await expect(wholesaleOrdersLink).toBeVisible();
  });

  for (const entry of [{ role: "salesman" as const }]) {
    test(`${entry.role} home copies the single invite code`, async ({
      page,
    }) => {
      await mockClipboard(page);
      await loginAs(page, entry.role);

      const inviteCode = (
        await page.getByTestId("home-invite-code").innerText()
      )
        .trim()
        .toUpperCase();

      // 紧凑首页优先展示邀请码本身；复制入口在迷你和普通卡片中保持同一语义。
      await page.getByTestId("home-invite-copy-code").click();

      const copiedCode = await page.evaluate(() =>
        window.localStorage.getItem("__lastCopiedInviteLink") ?? "",
      );

      expect(copiedCode).toBe(inviteCode);
      expect(copiedCode).not.toMatch(/-[TD]$/);
    });
  }

  test("wholesale order list can filter by ordered date range", async ({
    page,
  }) => {
    await loginAs(page, "administrator");
    await page.goto("/admin/wholesale/orders");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);
    await page.getByRole("button", { name: /更多筛选条件/ }).click();

    const orderedFromInput = page.getByLabel("下单日期从");
    const orderedToInput = page.getByLabel("下单日期到");
    const clearFiltersButton = page.getByRole("button", {
      name: "恢复默认范围",
    });
    const assessmentButton = page.getByRole("button", {
      name: "生成当前范围评估",
    });

    await expect(orderedFromInput).toBeVisible();
    await expect(orderedToInput).toBeVisible();
    // 评估按需展开，变更日期后保留用户的展开状态。
    await expect(page.getByText("AI订单评估")).toHaveCount(0);
    await expect(assessmentButton).toBeHidden();
    await page.getByRole("button", { name: "汇总与评估" }).click();
    await expect(assessmentButton).toBeVisible();

    const defaultRange = getLast30DaysDateRange();

    await expectDateControlValue(orderedFromInput, defaultRange.from);
    await expectDateControlValue(orderedToInput, defaultRange.to);
    await expect(clearFiltersButton).toBeDisabled();

    await fillDateControl(orderedFromInput, "2099-01-01");
    await fillDateControl(orderedToInput, "2099-01-31");

    await expectDateControlValue(orderedFromInput, "2099-01-01");
    await expectDateControlValue(orderedToInput, "2099-01-31");
    await expect(clearFiltersButton).toBeEnabled();
    await expect(assessmentButton).toBeDisabled();
    await expect(
      page.getByText("当前筛选条件下没有订单，调整日期或筛选条件后再生成评估。"),
    ).toBeVisible();

    await clearFiltersButton.click();

    await expectDateControlValue(orderedFromInput, defaultRange.from);
    await expectDateControlValue(orderedToInput, defaultRange.to);

    await page.route("**/api/wholesale/order-assessment", async (route) => {
      // 仅核对流式内容如何显示；两笔订单和评估正文是替身，不证明AI生成或数据库订单统计。
      const text = "**订单概况**\n* 当前范围共 2 笔订单。\n* 状态分布正常。";
      await route.fulfill({
        body: `${JSON.stringify({ type: "delta", text })}\n${JSON.stringify({ type: "completed", contentLength: text.length })}\n`,
        contentType: "application/x-ndjson; charset=utf-8",
      });
    });

    await expect(assessmentButton).toBeEnabled();
    await assessmentButton.click();

    const assessmentOutput = page.getByTestId(
      "wholesale-order-assessment-output",
    );

    await expect(assessmentOutput).toContainText("订单概况");
    await expect(assessmentOutput).toContainText("当前范围共 2 笔订单。");
    await expect(assessmentOutput).not.toContainText("**");
    await expect(assessmentOutput).not.toContainText("*");
  });

  test("admin settings only keep active wholesale rules and orders edit directly", async ({
    page,
  }) => {
    await loginAs(page, "administrator");
    await page.locator("aside").first().getByRole("link", { name: "系统设置", exact: true }).click();
    await expect(page).toHaveURL("/admin/settings");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);
    await expect(page.getByRole("heading", { name: "最新汇率", exact: true })).toBeVisible();
    const businessTab = page.getByRole("button", { name: "业务设置", exact: true });
    await businessTab.click();
    await expect(page).toHaveURL("/admin/settings?tab=business");
    await expect(businessTab).toHaveAttribute("aria-pressed", "true");
    await expect(visibleExactText(page, "批发订单业务员佣金")).toHaveCount(1);
    await page.reload();
    await expect(businessTab).toHaveAttribute("aria-pressed", "true");

    await expect(page.getByRole("heading", { name: "订单修改规则" })).toHaveCount(0);
    await expect(page.getByLabel("可直接修改天数")).toHaveCount(0);
    await expect(visibleExactText(page, "批发订单业务员佣金")).toHaveCount(1);
    await expect(visibleExactText(page, "批发推荐月订单金额佣金")).toHaveCount(1);
    await expect(page.getByText("采购订单业务员佣金", { exact: true })).toHaveCount(0);

    await page.goto("/admin/wholesale/orders");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);

    const editButton = page.getByRole("button", { name: "修改订单" }).first();
    await expect(editButton).toBeVisible();
    await editButton.click();

    await expect(page.getByRole("heading", { name: "修改批发订单" })).toBeVisible();
    await expect(page.getByLabel("客户支付金额")).toBeVisible();
    await expect(page.getByRole("button", { name: "保存修改" })).toBeVisible();

    await page.keyboard.press("Escape");
    await page.setViewportSize({ height: 844, width: 390 });

    // 旧书签在手机上也应直接进入统一设置的业务页签。
    await page.goto("/admin/wholesale/settings");
    await expect(page).toHaveURL("/admin/settings?tab=business");
    await expect(businessTab).toHaveAttribute("aria-pressed", "true");
    await expect(visibleExactText(page, "批发订单业务员佣金")).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "订单修改规则" })).toHaveCount(0);
    await expect(page.getByLabel("可直接修改天数")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /编辑|修改/ }).first()).toBeVisible();
    await expectNoDocumentHorizontalOverflow(page);

    await page.goto("/admin/wholesale/orders");
    await expect(page.getByRole("heading", { name: "批发订单" })).toBeVisible();
    await page.locator('[data-testid^="wholesale-order-card-"]').first().click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "修改订单" }),
    ).toBeVisible();
    await expectNoDocumentHorizontalOverflow(page);
  });

  test("admin wholesale customer page is separate from people management", async ({
    page,
  }) => {
    await loginAs(page, "administrator");

    await page.goto("/admin/wholesale/customers");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);
    await expect(page.getByRole("heading", { name: "客户管理" })).toBeVisible();
    await expect(page.getByRole("button", { name: "新增客户" })).toBeVisible();

    await page.goto("/admin/wholesale/people");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);
    await expect(page.getByRole("heading", { name: "人员管理" })).toBeVisible();
    await expect(page.getByText("业务员账户").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "新增客户" })).toHaveCount(0);
  });

  test("salesman wholesale customer page shares customers but hides people management", async ({
    page,
  }) => {
    await loginAs(page, "salesman");
    await page.goto("/salesman/wholesale/customers");
    await expectWorkspaceShell(page);
    await expectNotForbiddenPage(page);

    await expect(page.getByRole("heading", { name: "客户管理" })).toBeVisible();
    await expect(page.getByText("Wholesale Alpha").first()).toBeVisible();
    await expect(page.getByText("Wholesale Beta").first()).toBeVisible();
    // 批发客户是全员协作数据，即使历史客户最初由其他岗位建立，业务员也应能继续跟进。
    await expect(page.getByText("Legacy Wholesale Shop").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "人员管理" })).toHaveCount(0);

    await page.goto("/salesman/wholesale/people");
    await expectForbiddenPage(page);

    await page.setViewportSize({ height: 844, width: 390 });
    await page.goto("/salesman/wholesale/customers");
    await expect(page.getByRole("heading", { name: "客户管理" })).toBeVisible();
    await expect(page.getByRole("link", { name: "人员管理" })).toHaveCount(0);
    await expectNoDocumentHorizontalOverflow(page);
  });

});

function visibleExactText(page: Page, text: string) {
  return page.getByText(text, { exact: true }).filter({ visible: true });
}

async function mockClipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          window.localStorage.setItem("__lastCopiedInviteLink", value);
        },
      },
    });
  });
}

function getLast30DaysDateRange() {
  // 独立按上海日界计算含今天的30天，避免把生产函数自身拿来当测试期望。
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const to = today.toISOString().slice(0, 10);
  today.setUTCDate(today.getUTCDate() - 29);

  return {
    from: today.toISOString().slice(0, 10),
    to,
  };
}

async function expectNoDocumentHorizontalOverflow(page: Page) {
  const overflowPixels = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );

  expect(overflowPixels).toBeLessThanOrEqual(2);
}
