import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { executeLearningSql, loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test } from "./fixtures";

for (const [locale, width] of [["zh", 1440], ["en", 390], ["zh", 390], ["en", 1440]] as const) {
  test(`首页汇率和系统设置 ${locale}/${width}`, async ({ page, learningUser }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const copy = locale === "zh" ? zh : en;
    const settings = copy.SystemSettings;
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "bs-locale", value: locale, url: "http://localhost:3000" }]);
    await loginLearningUser(page, learningUser);
    const checkLayout = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${locale}-${width}.png`), animations: "disabled" });
    };
    // 用数据库数值独立核对两个报价，避免套用页面的价格换算和格式化实现。
    for (const currency of ["USD", "EUR"]) {
      const row = page.getByTestId(`home-rate-${currency}`);
      await expect(row).toBeVisible();
      const expected = executeLearningSql(`select daily_exchange_rate,round(daily_exchange_rate * 0.99,6)
        from public.exchange_rate where original_currency='${currency}' and target_currency='CNY'
        and rate_date <= public.current_exchange_rate_date()
        order by rate_date desc, provider_updated_at desc nulls last, fetched_at desc nulls last,
        created_at desc, id desc limit 1;`);
      if (expected) {
        expect((await row.locator("dd").allTextContents()).map(Number)).toEqual(expected.split("|").map(Number));
        await expect(row.locator("time")).toBeVisible();
      } else {
        await expect(row).toContainText(copy.DashboardHome.exchangeRates.empty);
      }
    }
    await checkLayout("home");
    if (width >= 1024) {
      const navigation = page.locator("aside").first();
      await expect(navigation.locator('a[href="/admin/settings"]')).toHaveCount(1);
      await expect(navigation.locator('a[href="/admin/wholesale/settings"]')).toHaveCount(0);
    }
    const all = page.getByRole("link", { name: copy.DashboardHome.exchangeRates.all, exact: true });
    await expect(all).toHaveAttribute("href", "/admin/settings");
    await all.click();
    await expect(page.getByRole("heading", { name: settings.metadata.adminTitle, exact: true })).toBeVisible();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await expect(button(settings.tabs.exchangeRates.title)).toHaveAttribute("aria-pressed", "true");
    await button(settings.leadLimits.title).click();
    await expect(page.getByTestId("lead-limit-discord")).toBeVisible();
    await checkLayout("limits");
    await button(settings.businessHeader.title).click();
    await expect(page).toHaveURL(/\/admin\/settings\?tab=business$/);
    const rules = page.locator('[data-testid^="business-parameter-row-"]:visible, [data-testid^="business-parameter-card-"]:visible');
    await expect(rules).toHaveCount(3);
    if (width >= 1024) {
      await expect(rules.first().getByRole("button", { name: copy.Commission.settings.actions.edit, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await checkLayout("business");
    await page.goBack();
    await expect(page.getByTestId("lead-limit-discord")).toBeVisible();
    await page.goForward();
    await page.reload();
    await expect(rules).toHaveCount(3);
    await page.goto("/admin/wholesale/settings");
    await expect(page).toHaveURL(/\/admin\/settings\?tab=business$/);
    await expect(rules).toHaveCount(3);
    expect(errors).toEqual([]);
  });
}

test("手机菜单只保留全局设置，业务参数读取失败时可以切换或重试", async ({ page, learningUser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: "bs-locale", value: "zh", url: "http://localhost:3000" }]);
  await loginLearningUser(page, learningUser);
  const header = page.locator("header").first();
  await header.getByRole("button", { name: "首页", exact: true }).click();
  const menu = header.locator('nav[aria-hidden="false"]');
  await expect(menu.locator('a[href="/admin/wholesale/settings"]')).toHaveCount(0);
  const settings = menu.locator('a[href="/admin/settings"]');
  await expect(settings).toHaveCount(1);
  await settings.click();
  const business = page.getByRole("button", { name: "业务设置", exact: true });
  await page.route("**/rpc/list_business_parameter_settings", (route) =>
    route.fulfill({ status: 403, json: { message: "Test read failure" } }), { times: 2 });
  await business.click();
  await expect(page.getByText(zh.SystemSettings.businessHeader.loadError)).toBeVisible();
  await page.getByRole("button", { name: "线索领取上限", exact: true }).click();
  await expect(page.getByTestId("lead-limit-partner")).toBeVisible();
  await business.click();
  await page.getByRole("button", { name: zh.SystemSettings.businessHeader.retry, exact: true }).click();
  await expect(page.getByTestId("business-parameter-card-wholesale_referral_waybill_bonus")).toBeVisible();
});

test.describe("客户的首页", () => {
  test.use({ learningRole: "client" });
  test("不显示内部报价和汇率入口", async ({ page, learningUser }) => {
    await loginLearningUser(page, learningUser);
    await expect(page.locator("#home-rates-title")).toHaveCount(0);
    await expect(page.locator('a[href="/client/settings"]')).toHaveCount(0);
  });
});
