import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

import { readDisposablePostgresTarget } from "../test-support/disposable-fixture";
import { expectForbiddenPage, loginAs, setTestLocale } from "./helpers/auth";

test.beforeEach(({ baseURL }) => {
  // 登录和进入首页可能写入已读状态，入口测试仅使用隔离实例。
  readDisposablePostgresTarget(
    {
      baseURL,
      supabaseURL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      mode: process.env.PT5_E2E_FIXTURE_MODE,
      project: process.env.PT5_E2E_DATABASE_PROJECT,
      container: process.env.PT5_E2E_DATABASE_CONTAINER,
    },
    (args) => execFileSync("docker", args, { encoding: "utf8", timeout: 12_000, windowsHide: true }).trim(),
  );
});

for (const role of ["administrator", "manager", "finance", "salesman", "client"] as const) {
  test(`${role} 可从自己的工作区进入授信额度`, async ({ page }) => {
    const { workspacePath } = await loginAs(page, role);
    const path = `${workspacePath}/wholesale/credit`;
    const link = page.locator(`a[href="${path}"]`);
    await expect(page.locator("aside").first().locator(link)).toHaveText("授信额度");
    await page.locator("main").locator(link).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    const main = page.locator("main");
    await expect(main.getByRole("heading", { name: "授信额度", exact: true })).toBeVisible();
    await setTestLocale(page, "en");
    await page.reload();
    await expect(main.getByRole("heading", { name: "Credit facility", exact: true })).toBeVisible();
    await expect(page.locator("aside").first().locator(link)).toHaveAttribute("aria-current", "page");
  });
}

test("运营无授信入口，直接访问授信页面也会被拦截", async ({ page }) => {
  const { workspacePath } = await loginAs(page, "operator");
  const path = `${workspacePath}/wholesale/credit`;
  await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0);
  await page.goto(path);
  await expectForbiddenPage(page);
});
