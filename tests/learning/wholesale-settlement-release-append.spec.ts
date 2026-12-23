import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { executeLearningSql } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test } from "./fixtures";

// 故意使用西半球时区，确保纯日期不会回退一天，处理时间与服务端一致。
test.use({ timezoneId: "America/Los_Angeles" });

for (const [locale, width] of [["zh", 1440], ["en", 390]] as const) {
  const text = (locale === "zh" ? zh : en).UiText;
  const copy = text.components_dashboard_wholesale_wholesale_settlement_release_allocation_dialog;
  const table = text.components_dashboard_wholesale_wholesale_settlement_release_table;
  const section = text.components_dashboard_wholesale_wholesale_settlement_release_section;
  test(`跨月追加保留原分配并刷新新订单 ${locale}/${width}`, async ({ page, learningUser, learningStaff }, testInfo) => {
    const releaseId = randomUUID();
    const customerId = randomUUID();
    const firstOrderId = randomUUID();
    const secondOrderId = randomUUID();
    const owner = learningUser.id;
    const actor = learningStaff;
    const name = `Learning settlement ${releaseId}`;
    const read = () => JSON.parse(executeLearningSql(`select json_build_object(
      'release',(select json_build_object('id',id,'status',status,'revision',allocation_revision,
        'customer_id',allocation_customer_id,'amount',release_amount) from public.wholesale_settlement_releases where id='${releaseId}'),
      'allocations',(select coalesce(json_agg(a order by allocation_amount desc),'[]') from
        (select id,order_id,settlement_id,allocation_amount,status,reversed_by_user_id,reversed_at
         from public.wholesale_settlement_release_allocations where release_id='${releaseId}') a),
      'settlements',(select coalesce(json_agg(s order by settlement_amount desc),'[]') from
        (select id,order_id,settlement_amount,settlement_exchange_rate,settlement_rmb_amount
         from public.wholesale_order_settlements where source_settlement_release_id='${releaseId}') s));`));
    // 用人民币夹具验证实际收款与冲销，整条链路无需访问汇率供应商。
    executeLearningSql(`begin;
      insert into public.wholesale_customers(id,unique_name,created_by_user_id,assigned_sales_user_id,salesman_commission_cohort)
        values ('${customerId}','${name}','${owner}','${actor.id}','new');
      insert into public.wholesale_orders(id,order_number,customer_id,created_by_user_id,sales_user_id,order_month,ordered_at,customer_payment_amount,customer_payment_currency)
        values ('${firstOrderId}','${name}-1','${customerId}','${owner}','${learningStaff.id}',(date_trunc('month',now())-interval '1 month')::date,now()-interval '1 month',373.95,'CNY');
      insert into public.wholesale_settlement_releases(id,customer_id,customer_name,release_amount,release_currency,received_on,published_by_user_id)
        values ('${releaseId}',null,'${name}',1061.95,'CNY',(now() at time zone 'Asia/Shanghai')::date,'${owner}');
      commit;`);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat|React error #418/i.test(message.text())) {
        errors.push(message.text());
      }
    });
    try {
      await page.route("**/rpc/request_settlement_exchange_rate_repair", (route) => route.abort());
      await page.setViewportSize({ width, height: 900 });
      page.setDefaultTimeout(15000);
      await page.goto("/login");
      await page.locator('input[name="email"]').fill(actor.email);
      await page.locator('input[name="password"]').fill(actor.password);
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL("**/salesman/home");
      await page.context().addCookies([{ name: "bs-locale", value: locale, url: "http://localhost:3000" }]);
      await page.goto("/salesman/wholesale/settlement-releases");
      const acknowledge = (locale === "zh" ? zh : en).DashboardShell.announcements.acknowledge;
      const notice = page.getByRole("button", { name: acknowledge, exact: true });
      await page.addLocatorHandler(notice, async () => { await notice.click(); });
      const search = page.getByRole("searchbox", { name: section.attribute006, exact: true });
      await search.fill(name);
      const row = page.getByTestId(`wholesale-settlement-release-row-${releaseId}`);
      const start = row.getByRole("button", { name: table.text010.trim(), exact: true });
      await start.click();
      const allocation = page.getByRole("dialog", { name: copy.startTitle });
      await allocation.getByRole("combobox").click();
      await page.getByRole("option", { name, exact: true }).click();
      await allocation.getByRole("button", { name: copy.saveAllocations, exact: true }).click();
      await expect(allocation).toBeHidden();
      const partial = read();
      expect(partial.release.status).toBe("partially_allocated");
      expect(partial.settlements[0]).toMatchObject({ order_id: firstOrderId, settlement_amount: 373.95 });
      const dialog = page.getByRole("dialog");
      const open = () => row.getByRole("button", { name: table.text013.trim() }).click();
      const refresh = dialog.getByRole("button", { name: copy.refreshOrders });
      const append = dialog.getByRole("button", { name: copy.appendSave });
      const list = text.components_dashboard_wholesale_wholesale_settlement_release_allocation_order_list;
      const find = dialog.getByRole("searchbox", { name: list.searchLabel });
      const input = (id: string) => dialog.getByTestId("settlement-allocation-order-" + id).getByRole("spinbutton");
      await expect(row.getByRole("button", { name: table.text014.trim() })).toBeVisible();
      await open();
      await expect(refresh).toBeEnabled();
      await expect(dialog.getByText(copy.historyTitle)).toBeVisible();
      await expect(dialog.getByRole("combobox")).toBeDisabled();
      await expect(dialog.getByRole("button", { name: copy.clearAllocations })).toHaveCount(0);
      await expect(input(firstOrderId)).toHaveCount(0);
      await expect(append).toBeDisabled();
      // 模拟另一个窗口刚创建同一客户的新订单。
      executeLearningSql(`insert into public.wholesale_orders(id,order_number,customer_id,created_by_user_id,sales_user_id,order_month,ordered_at,customer_payment_amount,customer_payment_currency)
        values ('${secondOrderId}','${name}-2','${customerId}','${owner}','${learningStaff.id}',date_trunc('month',now())::date,now(),800,'CNY');`);
      await find.fill(name + "-２");
      await expect(dialog.getByText(list.noSearchResult, { exact: true })).toBeVisible();
      if (locale === "zh") {
        await refresh.click();
        await expect(find).toHaveValue(name + "-２");
      } else {
        await page.keyboard.press("Escape");
        await open();
      }
      await expect(input(secondOrderId)).toBeVisible({ timeout: 15000 });
      await input(secondOrderId).fill("688.01");
      await expect(append).toBeDisabled();
      await dialog.getByRole("button", { name: copy.appendSuggestion }).click();
      await expect(input(secondOrderId)).toHaveValue("688.00");
      await find.fill(name + "-1");
      await find.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(input(secondOrderId)).toHaveCount(0);
      await refresh.click();
      await expect(append).toBeEnabled();
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await append.click();
      await expect(dialog).toBeHidden();
      const full = read();
      expect(full.release.status).toBe("allocated");
      expect(full.release.revision).toBe(partial.release.revision + 1);
      expect(full.allocations).toHaveLength(2);
      expect(full.allocations[1]).toEqual(partial.allocations[0]);
      expect(full.settlements).toEqual([
        expect.objectContaining({ order_id: secondOrderId, settlement_amount: 688 }),
        partial.settlements[0],
      ]);
      const expected = JSON.parse(executeLearningSql(`select json_build_object(
        'date',to_char(r.received_on,'YYYY/MM/DD'),
        'handled',to_char(max(a.created_at) at time zone 'Asia/Shanghai','YYYY/MM/DD HH24:MI'))
        from public.wholesale_settlement_releases r
        join public.wholesale_settlement_release_allocations a on a.release_id=r.id
        where r.id='${releaseId}' and a.status='active' group by r.received_on;`));
      const response = await page.reload();
      await search.fill(name);
      await expect(row).toContainText(table.status.allocated);
      expect(errors).toEqual([]);
      const html = await response!.text();
      for (const [slot, value] of [["received-on", expected.date], ["last-handled", expected.handled]]) {
        expect(html.includes(`data-slot="${slot}">${value}</span>`), `服务端应显示 ${value}`).toBe(true);
        const stamp = row.locator(`[data-slot="${slot}"]`);
        await expect(stamp).toBeVisible();
        await expect(stamp).toHaveText(value);
      }
      await row.getByRole("button", { name: table.text014.trim() }).click();
      await input(firstOrderId).fill("0");
      const save = dialog.getByRole("button", { name: copy.saveAllocations });
      await save.click();
      await expect(dialog.getByText(copy.confirmTitle)).toBeVisible();
      await expect(dialog).toContainText(name + "-1");
      await dialog.getByRole("button", { name: copy.back }).click();
      expect(read()).toEqual(full);
      await save.click();
      await dialog.getByRole("button", { name: copy.confirmChanges }).click();
      await expect(dialog).toBeHidden();
      const adjusted = read();
      expect(adjusted.release.status).toBe("partially_allocated");
      expect(adjusted.settlements).toEqual([full.settlements[0]]);
      expect(adjusted.allocations[1].status).toBe("reversed");
      // 同一订单追加时，数据库按一个新合计替换该订单原记录，必须先确认。
      await open();
      await input(secondOrderId).fill("112.01");
      await expect(append).toBeDisabled();
      await input(secondOrderId).fill("112");
      await append.click();
      await expect(dialog.getByText(copy.confirmTitle)).toBeVisible();
      expect(read()).toEqual(adjusted);
      await dialog.getByRole("button", { name: copy.confirmChanges }).click();
      await expect(dialog).toBeHidden();
      expect(read().settlements).toEqual([
        expect.objectContaining({ order_id: secondOrderId, settlement_amount: 800 }),
      ]);
      expect(errors).toEqual([]);
    } finally {
      executeLearningSql(`begin;
        delete from public.wholesale_settlement_release_allocations where release_id='${releaseId}';
        delete from public.wholesale_order_settlements where source_settlement_release_id='${releaseId}' and created_by_user_id='${actor.id}';
        delete from public.wholesale_settlement_releases where id='${releaseId}' and published_by_user_id='${owner}';
        delete from public.wholesale_orders where id in ('${firstOrderId}','${secondOrderId}') and created_by_user_id='${owner}';
        delete from public.wholesale_customers where id='${customerId}' and created_by_user_id='${owner}';
        commit;`);
      expect(read()).toEqual({ release: null, allocations: [], settlements: [] });
      const remaining = executeLearningSql(`select (select count(*) from public.wholesale_orders where id in ('${firstOrderId}','${secondOrderId}'))+
        (select count(*) from public.wholesale_customers where id='${customerId}');`);
      expect(remaining).toBe("0");
      await writeFile(testInfo.outputPath("settlement-append-cleanup.json"), JSON.stringify({ releases: 0, allocations: 0, settlements: 0, ordersAndCustomers: 0 }));
    }
  });
}
