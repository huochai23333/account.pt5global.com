import { expect, test, type Page } from "@playwright/test";
import { withLeadSources } from "../test-support/lead-sources-fixture";
import { readLocalSalesLeadCustomerProof as proof } from "../test-support/sales-lead-conversion-store";
import { readLocalPostgresRows } from "./helpers/local-postgres-query";
import { runLocalSupabaseSql } from "./helpers/local-supabase";

// 与 sales-lead-sources 共用空大厅、专属本地 Auth、Docker/Kong 归属和暂停调度检查。
// 用例会短暂修改全局配置，只在同一专属实例串行执行，登录过程不录制口令。
test.use({ trace: "off", video: "off", screenshot: "off", actionTimeout: 15_000 });

const defaults = { discord: 1, legacy: 5, partner: 5 };
const changed = { discord: 0, legacy: 2, partner: 6 };
const sources = ["discord", "legacy", "partner"] as const;
type Settings = typeof defaults & { version: number };

function readSettings() {
  const rows = readLocalPostgresRows<Settings>(
    "select discord, legacy, partner, version from public.sales_lead_daily_limits",
  );
  expect(rows).toHaveLength(1);
  expect(Number.isSafeInteger(rows[0].version)).toBe(true);
  return rows[0];
}

function restoreSettings(before: Settings) {
  const current = readSettings();
  if (current.version === before.version) {
    expect(current).toEqual(before);
    return;
  }
  // 即使页面丢失成功回执也先读回。版本或任一来源的值不符时，保留现场，避免覆盖其他操作。
  expect(current).toEqual({ ...changed, version: before.version + 1 });
  const restored = runLocalSupabaseSql(`
    update public.sales_lead_daily_limits
    set discord=${before.discord}, legacy=${before.legacy}, partner=${before.partner}
    where version=${current.version} and discord=${changed.discord}
      and legacy=${changed.legacy} and partner=${changed.partner}
    returning version`);
  expect(restored).toBe(String(current.version + 1));
  expect(readSettings()).toEqual({ ...before, version: current.version + 1 });
}

async function checkSettings(page: Page, expected: typeof defaults, english = false) {
  const tab = page.getByRole("button", { name: english ? "Lead claim limits" : "线索领取上限" });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-pressed", "true");
  for (const kind of sources) {
    await expect(page.getByTestId("lead-limit-" + kind)).toHaveValue(String(expected[kind]));
  }
  await expect(page.getByTestId("save-lead-limits")).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test("系统设置保存各来源领取上限，拒绝旧版本覆盖并立即限制业务员领取", async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000);
  await withLeadSources(browser, baseURL, async ({ admin, first, pageFor, leads }) => {
    const before = readSettings();
    expect(before).toMatchObject(defaults);
    const [settings, sale] = await Promise.all([pageFor(admin), pageFor(first)]);
    const stale = await settings.context().newPage();
    const errors: string[] = [];
    for (const page of [settings, stale, sale]) {
      page.on("pageerror", error => errors.push(error.name));
      page.on("console", message => {
        if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
          errors.push(message.text().slice(0, 100));
        }
      });
    }

    await sale.goto("/salesman/settings");
    await expect(sale.getByText("最新汇率", { exact: true })).toBeVisible();
    await expect(sale.getByRole("button", { name: "线索领取上限" })).toHaveCount(0);
    await expect(sale.getByTestId("save-lead-limits")).toHaveCount(0);
    await settings.getByRole("link", { name: "系统设置", exact: true }).click();
    await expect(settings).toHaveURL(/\/admin\/settings$/);
    await expect(settings.getByRole("heading", { name: "最新汇率" })).toBeVisible();
    await stale.goto("/admin/settings");
    for (const page of [settings, stale]) {
      await checkSettings(page, defaults);
    }
    await settings.screenshot({ path: info.outputPath("lead-limits-defaults.png"), animations: "disabled" });
    await stale.getByTestId("lead-limit-discord").fill("3");
    const save = settings.getByTestId("save-lead-limits");
    for (const value of ["", "-1", "1.5", "2147483648"]) {
      await settings.getByTestId("lead-limit-discord").fill(value);
      await expect(save).toBeDisabled();
    }
    for (const kind of sources) {
      await settings.getByTestId("lead-limit-" + kind).fill(String(changed[kind]));
    }
    await expect(save).toBeEnabled();
    const saved = { ...changed, version: before.version + 1 };
    try {
      await save.click();
      await expect(settings.getByText("领取上限已保存。", { exact: true })).toBeVisible();
      expect(readSettings()).toEqual(saved);
      await stale.getByTestId("save-lead-limits").click();
      await expect(stale.getByText("设置已被其他人修改。请重新加载后再试。")).toBeVisible();
      expect(readSettings()).toEqual(saved);

      for (const locale of ["zh", "en"]) {
        await settings.context().addCookies([{ name: "bs-locale", url: baseURL!, value: locale }]);
        await settings.reload();
        for (const width of [1440, 390]) {
          await settings.setViewportSize({ width, height: 920 });
          await checkSettings(settings, changed, locale === "en");
          await settings.screenshot({ path: info.outputPath(`lead-limits-${locale}-${width}.png`), animations: "disabled" });
        }
      }

      const [, discord, legacy] = leads;
      await sale.goto("/salesman/wholesale/leads");
      const summary = sale.getByTestId("sales-lead-rules").locator("summary");
      await expect(summary).toContainText("每日限领 Discord 0 条、国际站 2 条、合作伙伴 6 条");
      await sale.getByTestId("lead-source-discord").click();
      const original = proof(discord.id);
      await sale.getByTestId("claim-lead-" + discord.id).click();
      await expect(sale.getByText("管理员已暂停此来源的线索领取。")).toBeVisible();
      expect(proof(discord.id)).toEqual(original);
      await sale.getByTestId("lead-source-legacy").click();
      await sale.getByTestId("claim-lead-" + legacy.id).click();
      await expect(sale.getByTestId("convert-lead-" + legacy.id)).toBeVisible();
      expect(proof(legacy.id)).toMatchObject({ status: "claimed", lead_owner: first.id, assignment_owner: first.id });
      expect(errors).toEqual([]);
    } finally {
      restoreSettings(before);
    }
  });
});
