import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { executeLearningSql, loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test } from "./fixtures";

for (const [locale, width] of [["zh", 1440], ["en", 390]] as const) {
  const text = (locale === "zh" ? zh : en).UiText;
  const filters = text.components_dashboard_wholesale_wholesale_commission_section;
  const feedback = (locale === "zh" ? zh : en).WholesaleBusiness.commissionBoards;
  const recheck = (locale === "zh" ? zh : en).DuplicateChecks.commissionForm;
  test(`批发提成重复提交与结算回执 ${locale}/${width}`, async ({ page, learningUser }, testInfo) => {
    const id = randomUUID();
    const orderId = randomUUID();
    const customerId = randomUUID();
    const name = `Learning commission ${orderId.slice(0, 8)}`;
    const owner = learningUser.id;
    const read = () => JSON.parse(executeLearningSql(`select coalesce((select row_to_json(r) from (
      select id, order_id, status, settled_at, settled_by_user_id, commission_amount_rmb, xmin::text as version,
        to_char(calculated_at at time zone 'Asia/Shanghai', 'YYYY-MM') as calculated_month
      from public.wholesale_commissions where id='${id}'
    ) r), 'null'::json);`));
    const target = new RegExp("/(rpc/settle_wholesale_commission$|wholesale_commissions[?].*order_id=eq[.]"+orderId+")");
    const errors: string[] = [];
    let writes = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (target.test(request.url()) && request.method() === "POST") writes += 1;
    });
    try {
      executeLearningSql(`begin;
        insert into public.wholesale_customers(id,unique_name,created_by_user_id,salesman_commission_cohort)
          values ('${customerId}','${name}','${owner}','new');
        set local request.jwt.claim.sub='${owner}';
        insert into public.wholesale_orders(id,order_number,customer_id,created_by_user_id,sales_user_id,order_month,ordered_at,customer_payment_amount,customer_payment_currency,product_purchase_amount)
          select '${orderId}','${name}','${customerId}','${owner}',user_id,date_trunc('month',now())::date,now(),10000,'CNY',9000
          from public.user_profiles where public.has_salesman_business_access(user_id,'wholesale') limit 1;
        insert into public.wholesale_order_settlements(order_id,settlement_amount,settlement_exchange_rate,settled_on)
          values('${orderId}',10000,1,current_date);
        update public.wholesale_commissions set id='${id}' where order_id='${orderId}';
        commit;`);
      const before = read();
      expect(before).toMatchObject({ id, order_id: orderId, status: "pending", settled_at: null });
      expect(before.commission_amount_rmb).toBeGreaterThan(0);
      await page.setViewportSize({ width, height: 900 });
      await loginLearningUser(page, learningUser);
      await page.context().addCookies([{ name: "bs-locale", value: locale, url: "http://localhost:3000" }]);
      await page.goto("/admin/wholesale/commission?board=salesman");
      const board = page.locator('[data-commission-board="salesman"]');
      const search = board.getByPlaceholder(filters.attribute005);
      await search.fill(name);
      const row = board.locator("tr:visible, article:visible").filter({ hasText: name });
      const settle = row.getByRole("button", { name: feedback.confirm, exact: true });
      await expect(settle).toBeEnabled();
      await page.route(target, async (route) => {
        if (route.request().method() === "GET" && locale === "zh") {
          await route.abort("connectionreset");
          return;
        }
        if (route.request().method() === "POST" && writes === 1) {
          const response = await route.fetch({ maxRetries: 0 });
          expect(response.ok()).toBe(true);
          expect(read().status).toBe("settled");
          await route.abort("connectionreset");
          return;
        }
        await route.continue();
      });
      await settle.click();
      const dialog = page.getByRole("dialog");
      const confirm = dialog.getByRole("button", { name: feedback.confirm, exact: true });
      if (locale === "en") {
        // 提交前核对失败时不允许写入，保持原弹窗供操作者重试。
        const lookup = /\/wholesale_commissions\?.*commission_basis_amount_rmb/;
        await page.route(lookup, (route) => route.fulfill({ status: 403, json: { message: "fixture" } }));
        await confirm.click();
        await expect(dialog.getByText(recheck.unavailable, { exact: true })).toBeVisible();
        expect(writes).toBe(0);
        expect(read()).toEqual(before);
        await page.unroute(lookup);
      }
      await confirm.evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
      });
      await expect.poll(() => read().status).toBe("settled");
      const committed = read();
      expect(committed.version).not.toBe(before.version);
      expect(committed).toMatchObject({ id, order_id: orderId, commission_amount_rmb: before.commission_amount_rmb, settled_by_user_id:owner,settled_at: expect.any(String) });
      expect(writes).toBe(1);
      if (locale === "zh") {
        await expect(page.getByText(feedback.settlementUnconfirmed, { exact: true })).toBeVisible({ timeout: 25_000 });
        await expect(settle).toBeEnabled();
        await page.unroute(target);
        await settle.click();
        await confirm.click();
        await expect(dialog.getByText(recheck.changed, { exact: true })).toBeVisible();
        await expect(confirm).toBeDisabled();
        expect(writes, "首次提交已落账，重读后必须在第二次写入前停止").toBe(1);
        expect(read(), "复核不能改写已结算时间或版本").toEqual(committed);
        await expect(page.getByText(feedback.settlementSaved, { exact: true })).toHaveCount(0);
        await dialog.getByRole("button", { name: feedback.back, exact: true }).click();
      } else {
        await expect(page.getByText(feedback.settlementSaved, { exact: true })).toBeVisible();
        await expect(settle).toHaveCount(0);
      }
      await page.reload();
      await search.fill(name);
      await expect(settle).toHaveCount(0);
      await expect(row.getByText(feedback.settled, { exact: true })).toBeVisible();
      const total = board.locator('[data-slot="metric-card"]').filter({ hasText: feedback.paidTotal });
      await expect(total).toHaveCount(0);
      const month = board.getByRole("combobox", { name: feedback.calculatedMonth });
      await month.click();
      await page.getByRole("option", { name: committed.calculated_month, exact: true }).click();
      await expect(total).toContainText(
        new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" }).format(committed.commission_amount_rmb),
      );
      await search.fill(name + "-missing");
      await expect(total).toHaveCount(0);
      await search.fill(name);
      await month.click();
      await page.getByRole("option", { name: feedback.allMonths, exact: true }).click();
      await expect(total).toHaveCount(0);
      expect(read()).toEqual(committed);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("commission.png"), animations: "disabled" });
      await writeFile(testInfo.outputPath("commission-receipt.json"), JSON.stringify({ before, committed, writes }, null, 2));
    } finally {
      executeLearningSql(`begin;
        delete from public.wholesale_orders where id='${orderId}' and created_by_user_id='${owner}';
        delete from public.wholesale_customers where id='${customerId}' and created_by_user_id='${owner}';
        commit;`);
      expect(read()).toBeNull();
      expect(executeLearningSql(`select (select count(*) from public.wholesale_orders where id='${orderId}')+
        (select count(*) from public.wholesale_customers where id='${customerId}');`)).toBe("0");
      await writeFile(testInfo.outputPath("commission-cleanup.json"), JSON.stringify({ commissions: 0, orders: 0, customers: 0 }));
    }
  });
}

test.describe("客户提成权限", () => {
  test.use({ learningRole: "client" });
  test("业务员提成标签不会向客户挂载，刷新后保持推荐佣金范围", async ({ page, learningUser }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await loginLearningUser(page, learningUser);
    for (const [locale, width] of [["zh", 1440], ["en", 390]] as const) {
      const messages = locale === "zh" ? zh : en;
      const records = messages.WholesaleBusiness.commissionBoards;
      await page.context().addCookies([{ name: "bs-locale", value: locale, url: "http://localhost:3000" }]);
      await page.setViewportSize({ width, height: 900 });
      // 刻意在地址中要求内部标签，权限仍应以服务端允许范围为准。
      await page.goto("/client/wholesale/commission?board=salesman");
      const expectReferralOnly = async () => {
        await expect(page.locator('[data-commission-board="referrals"]')).toBeVisible();
        await expect(page.locator('[data-commission-board="salesman"]')).toHaveCount(0);
        await expect(page.getByRole("button", { name: records.confirm, exact: true })).toHaveCount(0);
      };
      await expectReferralOnly();
      await page.reload();
      await expectReferralOnly();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
    expect(errors).toEqual([]);
  });
});
