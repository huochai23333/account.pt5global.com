import { randomUUID } from "node:crypto";
import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { executeLearningSql, loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test } from "./fixtures";

for (const [locale, width] of [["zh", 1440], ["en", 390]] as const) {
  test(`跨月重单、提交期间新增计提、同额收款 ${locale}/${width}`, async ({ page, learningUser }) => {
    const m = locale === "zh" ? zh : en;
    const warnings = m.DuplicateChecks;
    const owner = learningUser.id;
    const customer = randomUUID();
    const ids = [randomUUID(), randomUUID()];
    const name = "Check " + customer.slice(0, 12);
    const numbers = ids.map(id => "D" + id.slice(0, 10));
    const add = (i: number) => executeLearningSql(`begin;
      set local request.jwt.claim.sub='${owner}';
      insert into public.wholesale_orders(id,order_number,customer_id,created_by_user_id,sales_user_id,
        order_month,ordered_at,customer_payment_amount,customer_payment_currency,product_purchase_amount)
        select '${ids[i]}','${numbers[i]}','${customer}','${owner}',user_id,
          (date_trunc('month',now())-interval '${i} months')::date,now(),10000,'CNY',9000
        from public.user_profiles where status='active' and public.has_salesman_business_access(user_id,'wholesale')
        order by user_id limit 1;
      insert into public.wholesale_order_settlements(order_id,settlement_amount,settlement_exchange_rate,settled_on)
        values('${ids[i]}',10000,1,current_date);
      commit;`);
    const errors: string[] = [];
    const writes: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", r => {
      if (r.method() === "POST" && /rpc\/(settle_wholesale_commission|create_wholesale_settlement_release)/.test(r.url())) {
        writes.push(r.url());
      }
    });
    // 所有测试数据仅限本机，预警出现后不再提交，独立读回验证状态。
    executeLearningSql(`insert into public.wholesale_customers(id,unique_name,created_by_user_id,salesman_commission_cohort)
      values ('${customer}','${name}','${owner}','new');`);
    try {
      add(0);
      await page.setViewportSize({ width, height: 900 });
      await loginLearningUser(page, learningUser);
      await page.context().addCookies([{ name: "bs-locale", value: locale, url: "http://localhost:3000" }]);
      await page.goto("/admin/wholesale/commission?board=salesman");
      const board = page.locator('[data-commission-board="salesman"]');
      await board.getByPlaceholder(m.UiText.components_dashboard_wholesale_wholesale_commission_section.attribute005).fill(name);
      const row = board.locator("tr:visible, article:visible").filter({ hasText: name });
      const action = { name: m.WholesaleBusiness.commissionBoards.confirm, exact: true };
      await row.getByRole("button", action).click();
      const dialog = page.getByRole("dialog");
      const confirm = dialog.getByRole("button", action);
      await expect(confirm).toBeEnabled();
      add(1);
      await confirm.click();
      const review = dialog.getByRole("checkbox");
      await expect(review).toBeVisible();
      await expect(dialog).toContainText(numbers[1]);
      await expect(confirm).toBeDisabled();
      await review.click();
      await expect(confirm).toBeEnabled();
      await dialog.getByRole("button", { name: m.WholesaleBusiness.commissionBoards.back, exact: true }).click();
      expect(executeLearningSql(`select count(*) from public.wholesale_commissions
        where order_id in ('${ids[0]}','${ids[1]}') and status='pending' and settled_at is null;`)).toBe("2");

      await page.goto("/admin/wholesale/orders");
      await page.getByRole("button", { name: locale === "zh" ? /全部可见订单/ : /All visible orders/ }).click();
      for (const n of numbers) await expect(page.getByRole("button", {
        name: warnings.inspect.replace("{number}", n), exact: true,
      })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

      await page.goto("/admin/wholesale/settlement-releases");
      const form = m.UiText.components_dashboard_wholesale_wholesale_settlement_release_dialogs;
      const section = m.UiText.components_dashboard_wholesale_wholesale_settlement_release_section;
      await page.getByRole("button", { name: section.text001.trim(), exact: true }).click();
      await dialog.locator('input[name="customer_name"]').fill(name);
      const amount = dialog.locator('input[name="release_amount"]');
      await amount.fill("10000");
      await dialog.getByRole("combobox", { name: form.attribute008, exact: true }).click();
      await page.getByRole("option", { name: "CNY", exact: true }).click();
      const publish = dialog.getByRole("button", { name: form.text003.trim(), exact: true });
      for (const n of numbers) await expect(dialog).toContainText(n);
      await expect(publish).toBeDisabled();
      await dialog.getByRole("checkbox").click();
      await expect(publish).toBeEnabled();
      await amount.fill("10000.01");
      await expect(dialog.getByRole("checkbox")).toHaveCount(0);
      await amount.fill("10000");
      await expect(publish).toBeDisabled();
      expect(writes).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      executeLearningSql(`begin;
        delete from public.wholesale_orders where id in ('${ids[0]}','${ids[1]}') and created_by_user_id='${owner}';
        delete from public.wholesale_customers where id='${customer}' and created_by_user_id='${owner}';
        commit;`);
      expect(executeLearningSql(`select (select count(*) from public.wholesale_customers where id='${customer}')+
        (select count(*) from public.wholesale_orders where customer_id='${customer}')+
        (select count(*) from public.wholesale_commissions where order_id in ('${ids[0]}','${ids[1]}'))+
        (select count(*) from public.wholesale_order_settlements where order_id in ('${ids[0]}','${ids[1]}'));`)).toBe("0");
    }
  });
}
