import { test, expect } from "./fixtures";
import zh from "../../messages/zh.json" with { type: "json" };
import en from "../../messages/en.json" with { type: "json" };
import { executeLearningSql, loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";

// 使用一次性管理员从真实入口只读检查工作台。汇总需要明确月份，切换视图不得提交业务操作。
for (const language of ["zh", "en"] as const) {
  test(`工作台常用操作和按月汇总 ${language}`, async ({ page, context, learningUser }, info) => {
    test.setTimeout(240_000);
    const copy = language === "zh" ? zh : en;
    const board = copy.WholesaleBusiness.commissionBoards;
    const menu = copy.DashboardShell.accountMenu;
    const customer = copy.UiText.components_dashboard_wholesale_wholesale_customers_section;
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat|react error|missing_message|intl_error/i.test(message.text()))
        errors.push(message.text());
    });
    await context.addCookies([{ name: "bs-locale", value: language, url: "http://localhost:3000" }]);
    await loginLearningUser(page, learningUser);
    const main = page.getByRole("main");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const visit = async (path: string) => {
      await page.goto("/admin/" + path);
      await page.waitForLoadState("networkidle");
      await expect(page).toHaveURL("http://localhost:3000/admin/" + path);
      await expect(main.getByRole("heading").first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", language === "zh" ? "zh-CN" : "en");
    };
    const layouts = async (name: string) => {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await expect(page.locator("nextjs-portal [data-nextjs-dialog]")).toHaveCount(0);
        await expect(main).not.toContainText(/Application error:|页面出现异常|Something went wrong/);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        if (name === "leads") await expect(main.getByRole("searchbox").first()).toBeInViewport();
        // 保持输入控件的原始样式，避免在水合时为光标写入临时样式。
        await page.screenshot({ path: info.outputPath(name + "-" + width + ".png"), animations: "disabled", caret: "initial" });
      }
    };
    const monthly = async (label: string, total: string) => {
      const selector = main.getByRole("combobox", { name: label, exact: true });
      const metric = main.locator('[data-slot="metric-card"]').getByText(total, { exact: true });
      await expect(selector).toBeVisible();
      await expect(metric).toHaveCount(0);
      await selector.click();
      const options = page.getByRole("option");
      await expect(options.first()).toBeVisible();
      // 允许干净的本地数据库没有相应明细，清楚记录实际覆盖了哪些月份选择。
      if (await options.count() > 1) {
        await options.nth(1).click();
        await expect(metric.first()).toBeVisible();
        await layouts("month-" + label);
        await selector.click();
        await options.first().click();
        await expect(metric).toHaveCount(0);
      } else {
        console.info("Empty month selector", label);
        info.annotations.push({ type: "empty", description: label });
        await page.keyboard.press("Escape");
      }
    };

    await expect(page.getByRole("heading", { name: copy.DashboardHome.roleTasks.title })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    const shell = copy.DashboardShell;
    const navigation = page.getByRole("navigation").filter({ hasText: shell.navSections.sales });
    const links = navigation.getByRole("link");
    const desktopUrls = await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")));
    expect(desktopUrls).toContain("/admin/wholesale/orders");
    expect(new Set(desktopUrls).size).toEqual(desktopUrls.length);
    const moduleSearch = page.getByRole("searchbox", { name: shell.navSearch.label });
    await moduleSearch.fill(learningUser.runId);
    await expect(page.getByText(shell.navSearch.empty)).toBeVisible();
    await button(shell.navSearch.clear).click();
    await expect(moduleSearch).toBeFocused();
    await expect(links).toHaveCount(desktopUrls.length);
    await layouts("home");
    const mobileMenu = page.locator('[data-slot="workspace-header"] button[aria-expanded]:has(+ nav)');
    await mobileMenu.click();
    await expect(navigation).toBeVisible();
    expect(await links.evaluateAll((items) => items.map((item) => item.getAttribute("href"))))
      .toEqual(desktopUrls.filter((url) => !["/admin/company-templates", "/admin/documents"].includes(url ?? "")));
    await mobileMenu.click();
    await button(menu.open).click();
    await expect(page.getByRole("link", { name: menu.personalSettings })).toHaveAttribute("href", "/admin/my");
    await expect(button(shell.logout)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await visit("wholesale/leads");
    const rules = page.getByTestId("sales-lead-rules");
    await rules.locator("summary").click();
    await expect(rules).toHaveAttribute("open", "");
    await rules.locator("summary").click();
    await layouts("leads");
    const firstLead = page.getByTestId(/^sales-lead-row-/).first();
    if (await firstLead.count()) {
      const expand = firstLead.locator("button[aria-controls][aria-expanded]");
      await expand.click();
      await expect(expand).toHaveAttribute("aria-expanded", "true");
      await expand.click();
      const name = firstLead.getByRole("heading").getByRole("button");
      await name.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(name).toBeFocused();
    }
    for (const path of ["wholesale/customers", "wholesale/people", "accounts", "wholesale/vip"]) {
      await visit(path);
      const search = main.getByRole("searchbox").first();
      await search.fill(learningUser.runId);
      await expect(main.getByRole("navigation", { name: copy.DashboardPagination.label })).toHaveCount(0);
      await button(copy.DashboardFramework.filters.clear).click();
      await expect(search).toHaveValue("");
      await layouts(path.split("/").pop()!);
      if (path === "wholesale/customers") {
        await button(customer.moreWays).click();
        await button(customer.enableWholesale).click();
        await expect(page.getByRole("dialog").getByRole("searchbox")).toBeVisible();
        await page.keyboard.press("Escape");
        await button(customer.text001).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
      }
    }
    await visit("wholesale/orders");
    const range = button(copy.WholesaleBusiness.ordersUi.summary.currentRange);
    await expect(range).toHaveAttribute("aria-expanded", "false");
    await layouts("orders");
    await range.click();
    await expect(range).toHaveAttribute("aria-expanded", "true");
    const input = main.getByRole("searchbox").first();
    const orderNumber = executeLearningSql("select order_number from public.wholesale_orders order by ordered_at desc limit 1;");
    await input.fill(orderNumber || "PT5-CHECK-123");
    await input.press("Enter");
    const exact = copy.OrderListFramework.exactSearch;
    await button(exact.action).click();
    if (orderNumber) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const columns = copy.WholesaleBusiness.ordersUi.compactColumns;
      const detail = button(orderNumber + " · " + columns.details);
      await expect(detail).toBeVisible();
      await expect(main.locator('[data-slot="pagination-count"]')).toHaveCount(0);
      await range.click();
      await expect(range).toHaveAttribute("aria-expanded", "false");
      await expect(detail).toBeInViewport();
      await button(columns.showAll).click();
      await expect(detail).toBeInViewport();
      await detail.click();
      await expect(page.getByRole("dialog")).toContainText(orderNumber);
      await page.keyboard.press("Escape");
      await button(columns.showCommon).click();
      await layouts("order-record");
    }
    await button(exact.exit).click();
    await expect(button(exact.exit)).toHaveCount(0);
    await visit("wholesale/settlement-releases");
    await expect(main.getByRole("searchbox").first()).toBeVisible();
    await layouts("settlements");
    await visit("company-expenses");
    await layouts("expenses");
    await monthly(copy.CompanyExpenses.filters.monthLabel, copy.CompanyExpenses.claims.total);
    await visit("wholesale/commission");
    await layouts("commission");
    const pager = main.getByRole("navigation", { name: copy.DashboardPagination.label });
    if (await pager.count()) {
      await pager.getByRole("button", { name: copy.DashboardPagination.next }).click();
      await expect(pager.getByRole("button", { name: copy.DashboardPagination.previous })).toBeEnabled();
      await pager.getByRole("button", { name: copy.DashboardPagination.previous }).click();
      await expect(pager.getByRole("button", { name: copy.DashboardPagination.previous })).toBeDisabled();
    }
    await monthly(board.calculatedMonth, board.paidTotal);
    await button(board.referrals).click();
    await layouts("referrals");
    const hasQuote = executeLearningSql(
      "select coalesce(public.get_today_order_exchange_rate('USD'), 0) > 0;",
    ) === "t";
    if (hasQuote) {
      await monthly(board.referralMonth, board.referralTotal);
    } else {
      const referrals = main.locator('[data-commission-board="referrals"]');
      await expect(referrals.getByRole("alert")).toContainText(board.missingReferralRate);
      await expect(referrals.locator('[data-slot="metric-card"]')).toHaveCount(0);
      info.annotations.push({ type: "missingRate", description: board.missingReferralRate });
    }
    await visit("wholesale/team");
    const toggle = page.getByTestId("team-toggle-history");
    await expect(toggle).toHaveText(copy.Teams.ui.showHistory);
    await layouts("team");
    await page.getByTestId("team-create").click();
    const teamDialog = page.getByRole("dialog");
    await expect(teamDialog.getByRole("link", { name: copy.Teams.ui.accounts })).toHaveAttribute("href", "/admin/accounts");
    await page.keyboard.press("Escape");
    await expect(teamDialog).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveText(copy.Teams.ui.showRecent);
    await toggle.click();
    await expect(toggle).toHaveText(copy.Teams.ui.showHistory);
    await page.reload();
    await expect(toggle).toHaveText(copy.Teams.ui.showHistory);
    expect(errors).toEqual([]);
  });
}

test("旧旅游地址显示找不到页面，批发订单仍能打开", async ({ page, context, learningUser }, testInfo) => {
  const origin = "http://localhost:3000";
  await context.addCookies([{ name: "bs-locale", value: "zh", url: origin }]);
  await loginLearningUser(page, learningUser);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 用真实会话访问已知业务地址。停用说明应在载入订单渲染器之前出现。
  for (const [locale, width, title] of [
    ["zh", 1440, "你访问的页面不存在"],
    ["en", 390, "The page you requested does not exist"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await context.addCookies([{ name: "bs-locale", value: locale, url: origin }]);
    await page.goto("/admin/tourism/orders");
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`tourism-disabled-${locale}-${width}.png`) });

    // 这些保留栏目仍受同一个业务入口守卫约束。
    for (const section of ["records", "team", "tasks", "commission"]) {
      await page.goto(`/admin/tourism/${section}`);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
    // 刷新历史佣金地址跳转后的说明页，确认页面不会暴露结算操作。
    await page.reload();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /标记已结算|Mark as paid/i })).toHaveCount(0);
  }

  await page.goto("/admin/wholesale/orders");
  await expect(page).toHaveURL(/\/admin\/wholesale\/orders$/);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("nextjs-portal [data-nextjs-dialog]")).toHaveCount(0);

  // 旅游设置同样停用，批发设置只能显示自己的业务参数。
  await context.addCookies([{ name: "bs-locale", value: "zh", url: origin }]);
  await page.goto("/admin/tourism/settings");
  await expect(page.getByRole("heading", { name: "你访问的页面不存在", exact: true })).toBeVisible();
  await page.goto("/admin/wholesale/settings");
  await expect(page).toHaveURL(/\/admin\/settings\?tab=business$/);
  await expect(page.getByTestId("business-parameter-card-wholesale_referral_order_amount_rate")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^(服务价格|服务订单折扣|零售服务费设置)$/ })).toHaveCount(0);

  // 用同一夹具身份验证数据库的独立边界，避免把页面跳转当成数据权限证明。
  const database = JSON.parse(executeLearningSql(`begin read only;
    set local role authenticated;
    set local "request.jwt.claim.sub" = '${learningUser.id}';
    select json_build_object(
      'tourismEnabled', public.is_workspace_business_enabled('tourism'::text),
      'wholesaleEnabled', public.is_workspace_business_enabled('wholesale'::text),
      'viewerRole', public.current_app_role(),
      'legacyOrderTable', to_regclass('public.order_overview')
    );
    rollback;`));
  expect(database).toEqual({
    tourismEnabled: false, wholesaleEnabled: true, viewerRole: "administrator",
    legacyOrderTable: null,
  });
  await testInfo.attach("tourism-database-boundary", { body: JSON.stringify(database), contentType: "application/json" });
  expect(errors).toEqual([]);
});

// 客户的资料库准入仍由 requireDocumentWorkspace 拒绝；说明页必须给出同一权限内的入口。
for (const role of ["client", "administrator"] as const) {
  test.describe(role, () => {
    test.use({ learningRole: role });
    test("服务说明页只显示本人可用入口，中英文及手机刷新一致", async ({
      page,
      context,
      learningUser,
    }, testInfo) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (["error", "warning"].includes(message.type()))
          errors.push(message.text());
      });
      await context.addCookies([
        { name: "bs-locale", value: "zh", url: "http://localhost:3000" },
      ]);
      await loginLearningUser(page, learningUser);
      const basePath = role === "client" ? "/client" : "/admin";
      for (const language of ["zh", "en"] as const) {
        await context.addCookies([
          { name: "bs-locale", value: language, url: "http://localhost:3000" },
        ]);
        await page.goto("/business-unavailable");
        const documentLink = page.locator(`a[href="${basePath}/documents"]`);
        await expect(documentLink).toHaveCount(role === "client" ? 0 : 1);
        await expect(
          page.locator(`a[href="${basePath}/company-templates"]`),
        ).toHaveCount(role === "client" ? 0 : 1);
        await expect(
          page.getByRole("heading", {
            name:
              language === "zh"
                ? "当前没有可使用的业务"
                : "No service is currently available for this account",
            exact: true,
          }),
        ).toBeVisible();
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 1000 });
          // 员工的资料入口仅在桌面可见，客户在任何宽度都不应收到不可用链接。
          if (role === "administrator") {
            if (width === 1440) await expect(documentLink).toBeVisible();
            else await expect(documentLink).toBeHidden();
          }
          // 页面不溢出仍可能把按钮挤成逐字换行，必须核对每个可见操作的文字布局。
          const wrappedActions = await page
            .locator("main a, main button")
            .evaluateAll((elements) =>
              elements
                .filter((element) => {
                  if (!element.getClientRects().length) return false;
                  const range = document.createRange();
                  range.selectNodeContents(element);
                  return range.getClientRects().length > 1;
                })
                .map((element) => element.textContent),
            );
          expect(wrappedActions).toEqual([]);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
          ).toBe(true);
          await page.screenshot({
            path: testInfo.outputPath(`notice-${language}-${width}.png`),
            fullPage: true,
          });
          await page.reload();
          await expect(documentLink).toHaveCount(role === "client" ? 0 : 1);
          await expect(
            page.locator("nextjs-portal [data-nextjs-dialog]"),
          ).toHaveCount(0);
        }
      }
      expect(errors).toEqual([]);
    });
  });
}
