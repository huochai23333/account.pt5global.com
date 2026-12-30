import { expect, test, type Page, type Response, type TestInfo } from "@playwright/test";
import {
  checkStoredContact,
  expireCurrentClaim,
  withLeadSources,
  type SourceCase,
} from "../test-support/lead-sources-fixture";
import {
  bindSalesLeadConversionManifest,
  createSalesLeadConversionManifest,
} from "../test-support/sales-lead-conversion-proof";
import { readLocalSalesLeadCustomerProof as proof } from "../test-support/sales-lead-conversion-store";
import { localSqlValue as quote, readLocalPostgresRows } from "./helpers/local-postgres-query";
import { chooseSelectOption } from "./helpers/select-control";

// 用独立生产构建指向同一个本机 Supabase。PLAYWRIGHT_SKIP_WEB_SERVER=1，PLAYWRIGHT_BASE_URL 为该构建地址。
// PT5_E2E_FIXTURE_MODE=disposable，PT5_E2E_DATABASE_PROJECT=pt5-e2e-leads-*，
// PT5_E2E_DATABASE_CONTAINER=supabase_db_<项目名>，NEXT_PUBLIC_SUPABASE_URL 指向本机 Kong。
// 仅给测试进程注入对应的 PT5_LEAD_FIXTURE_SERVICE_KEY，然后运行 playwright test tests/e2e/sales-lead-sources.spec.ts。
// 用真实登录表单并关闭自动录制，避免口令出现在跟踪文件中。
test.use({ trace: "off", video: "off", screenshot: "off", actionTimeout: 15_000 });

const row = (page: Page, lead: SourceCase) => page.getByTestId("sales-lead-row-" + lead.id).filter({ visible: true });
const source = (page: Page, lead: SourceCase) => page.getByTestId("lead-source-" + lead.kind).filter({ visible: true });
const rows = (page: Page) => page.locator('[data-testid^="sales-lead-row-"]:visible');

async function openDetail(page: Page, lead: SourceCase, visible: boolean, en = false) {
  const name = row(page, lead).getByRole("heading", { level: 3 }).getByRole("button", { name: lead.name, exact: true });
  await expect(name).toHaveAttribute("title", en ? "View details" : "查看详情");
  const data = page.waitForResponse(response =>
    response.url().includes("/rpc/get_sales_lead_detail") && response.request().postDataJSON()?.p_lead_id === lead.id);
  await name.click();
  const payload = await (await data).json();
  expect(payload.lead.contacts_visible).toBe(visible);
  expect(JSON.stringify(payload).includes(lead.contact)).toBe(visible);
  if (!visible) {
    expect(payload.contacts).toEqual([]);
    expect(payload.assignments).toEqual([]);
    expect(payload.lead).toMatchObject({ customer_profile: null, source_notes: null, source_url: null });
  }
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (visible) await expect(dialog).toContainText(lead.contact);
  else {
    await expect(dialog).toContainText(en ? "Claim this lead to see contact details" : "认领后可查看联系方式");
    await expect(dialog).not.toContainText(lead.contact);
    await expect(dialog.getByRole("button", { name: en ? "Add as customer" : "添加为客户" })).toHaveCount(0);
  }
  return dialog;
}

async function closeDetail(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function checkViews(page: Page, leads: SourceCase[], info: TestInfo) {
  const payloads: Promise<boolean>[] = [];
  const listen = (response: Response) => {
    if (!response.url().includes("/rpc/get_sales_lead_page") || response.request().method() !== "POST") return;
    payloads.push(response.text().then(text =>
      response.ok() && leads.every(lead => !text.includes(lead.contact)), () => false));
  };
  page.on("response", listen);
  for (const locale of ["en", "zh"]) {
    const en = locale === "en";
    await page.context().addCookies([{ name: "bs-locale", url: new URL(page.url()).origin, value: locale }]);
    const html = await (await page.reload())!.text();
    for (const lead of leads) expect(html.includes(lead.contact)).toBe(false);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      for (const lead of leads.slice(0, 3)) {
        await source(page, lead).click();
        await expect(source(page, lead)).toHaveAttribute("aria-pressed", "true");
        await expect(rows(page)).toHaveCount(lead.kind === "legacy" ? 5 : 1);
        await expect(row(page, lead)).toContainText(en ? "Claim this lead to see contact details" : "认领后可查看联系方式");
        await expect(row(page, lead)).not.toContainText(lead.contact);
        if (lead.kind === "discord") await expect(row(page, lead)).toContainText("English");
        if (lead.kind === "legacy") {
          const stage = page.getByRole("combobox", { name: en ? "Customer stage" : "客户阶段", exact: true });
          await chooseSelectOption(stage, { label: en ? "Repeat purchase" : "复购客户" });
          await expect(rows(page)).toHaveCount(1);
          await expect(row(page, lead)).toContainText(en ? "Repeat purchase" : "复购客户");
        }
        await source(page, lead).evaluate(element => {
          const top = element.getBoundingClientRect().top;
          window.scrollBy({ top: top - (innerWidth < 600 ? 200 : 120), behavior: "instant" });
        });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({ path: info.outputPath(locale + "-" + width + "-" + lead.kind + ".png"), animations: "disabled" });
        await page.getByRole("button", { name: en ? "Cards" : "卡片", exact: true }).click();
        const cards = page.getByTestId("sales-lead-cards");
        await expect(cards).toContainText(en ? "Claim this lead to see contact details" : "认领后可查看联系方式");
        await expect(cards).not.toContainText(lead.contact);
        await page.getByRole("button", { name: en ? "List" : "列表", exact: true }).click();
        await openDetail(page, lead, false, en);
        await closeDetail(page);
      }
    }
  }
  const query = page.getByLabel("搜索线索");
  const search = page.waitForResponse(response => response.url().includes("/rpc/get_sales_lead_page")
    && response.request().postDataJSON()?.p_search === leads[2].contact);
  await query.fill(leads[2].contact);
  expect((await (await search).json()).totalCount).toBe(0);
  await query.clear();
  await expect(row(page, leads[2])).toBeVisible();
  for (const lead of leads.slice(3)) {
    await chooseSelectOption(page.getByRole("combobox", { name: "客户阶段" }), { label: lead.stage! });
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, lead)).toContainText(lead.stage!);
  }
  page.off("response", listen);
  expect(payloads.length).toBeGreaterThanOrEqual(12);
  expect((await Promise.all(payloads)).every(Boolean)).toBe(true);
  await page.reload();
}

async function claim(page: Page, lead: SourceCase, owner: string) {
  await source(page, lead).click();
  await row(page, lead).getByTestId("claim-lead-" + lead.id).click();
  await expect(row(page, lead).getByTestId("convert-lead-" + lead.id)).toBeVisible();
  await expect(row(page, lead)).toContainText(lead.contact);
  const claimed = proof(lead.id);
  expect(claimed).toMatchObject({ status: "claimed", lead_owner: owner, assignment_owner: owner, customer_id: null });
  return claimed;
}

async function returnToHall(page: Page, lead: SourceCase) {
  const detail = await openDetail(page, lead, true);
  await detail.getByRole("button", { name: "退回大厅" }).click();
  await expect(page.getByRole("dialog").filter({ has: page.getByTestId("submit-lead-return") }))
    .toContainText("本人在认领当天主动退回，原来源恢复 1 个名额。");
  await page.getByTestId("sales-lead-action-note").fill("测试退回");
  await page.getByTestId("submit-lead-return").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, lead)).toHaveCount(0);
  expect(proof(lead.id)).toMatchObject({ status: "hall", assignment_id: null, lead_owner: null, customer_id: null });
}

async function convert(page: Page, lead: SourceCase, owner: string, duplicate?: string) {
  await page.reload();
  const claimed = await claim(page, lead, owner);
  const manifest = lead.manifest = createSalesLeadConversionManifest(lead.id, claimed, "测试备注 " + lead.id);
  await row(page, lead).getByTestId("convert-lead-" + lead.id).click();
  const name = page.getByTestId("lead-customer-name");
  const contacts = page.getByTestId("lead-customer-contacts");
  const submit = page.getByTestId("submit-lead-customer");
  await expect(submit).toBeEnabled();
  await expect(name).toHaveValue(lead.name);
  expect((await contacts.inputValue()).includes(lead.contact)).toBe(true);
  await name.clear();
  await expect(submit).toBeDisabled();
  if (duplicate) {
    await name.fill(duplicate);
    await submit.click();
    await expect(page.getByText("这个客户名称已经存在，请核对后调整名称。", { exact: true })).toBeVisible();
    expect(proof(lead.id)).toEqual(claimed);
  }
  await name.fill(manifest.customerName);
  await page.getByTestId("lead-customer-notes").fill(manifest.notes);
  await submit.evaluate((button: HTMLElement) => { button.click(); button.click(); });
  await expect(page.getByText("客户已保存，线索已成为客户。", { exact: true })).toBeVisible();
  const receipt = bindSalesLeadConversionManifest(manifest, proof(lead.id));
  expect(receipt).toMatchObject({ fixture_name_count: 1, owner, converted_by: owner });
  checkStoredContact(lead);
  await page.reload();
  await source(page, lead).click();
  await page.getByRole("button", { name: /^已成为客户/ }).click();
  const detail = await openDetail(page, lead, true);
  await expect(detail).toContainText(receipt.customer_id);
  await closeDetail(page);
  expect(proof(lead.id)).toEqual(receipt);
  return manifest.customerName;
}

test("三类线索按权限显示，认领后通过客户表单绑定，退回和转交同步撤权", async ({ browser, baseURL }, info) => {
  test.setTimeout(420_000);
  await withLeadSources(browser, baseURL, async ({ admin, first, second, leads, pageFor }) => {
    const [manager, sale, peer] = await Promise.all([pageFor(admin), pageFor(first), pageFor(second)]);
    const [partner, discord, legacy, inquiry, sample, purchased] = leads;
    const errors: string[] = [];
    for (const page of [manager, sale, peer]) {
      page.on("pageerror", error => errors.push(error.name));
      page.on("response", response => {
        const path = new URL(response.url()).pathname;
        if (response.status() >= 400 && !/\/(claim_sales_lead|convert_sales_lead_to_customer|get_sales_lead_detail)$/.test(path)) {
          errors.push(response.status() + " " + path);
        }
      });
      page.on("console", message => {
        if (message.type() === "error" && !/Failed to load resource/.test(message.text())) {
          errors.push(message.text().slice(0, 100));
        }
      });
    }
    await test.step("管理员始终可见，业务员认领前无联系方式，覆盖中英文桌面与手机", async () => {
      for (const lead of [partner, discord, legacy]) {
        await source(manager, lead).click();
        await expect(row(manager, lead)).toContainText(lead.contact);
        await expect(manager.getByRole("button", { name: "立即同步" })).toHaveCount(lead.kind === "legacy" ? 0 : 1);
        await openDetail(manager, lead, true);
        await closeDetail(manager);
      }
      await checkViews(sale, leads, info);
    });
    await test.step("其他业务员不能重复认领，退回后详情、服务端返回值恢复遮挡", async () => {
      await peer.reload();
      const claimed = await claim(sale, partner, first.id);
      await row(peer, partner).getByTestId("claim-lead-" + partner.id).click();
      await expect(peer.getByText("这条线索刚刚已被其他业务员认领。")).toBeVisible();
      expect(proof(partner.id)).toEqual(claimed);
      await returnToHall(sale, partner);
      await sale.reload();
      await openDetail(sale, partner, false);
      await closeDetail(sale);
    });
    const duplicate = await test.step("合作伙伴重新认领并创建客户", () => convert(peer, partner, second.id));
    await test.step("Discord 创建客户，验证重名不改变认领", () => convert(sale, discord, first.id, duplicate));
    await test.step("国际站线索创建并绑定客户，刷新后核对编号", () => convert(sale, legacy, first.id));
    await test.step("管理员转派后，原业务员已打开的详情和列表撤权", async () => {
      await sale.reload();
      await claim(sale, inquiry, first.id);
      await openDetail(sale, inquiry, true);
      await manager.reload();
      await source(manager, inquiry).click();
      await manager.getByRole("button", { name: /^全部认领/ }).click();
      const detail = await openDetail(manager, inquiry, true);
      await detail.getByRole("button", { name: "安排业务员" }).click();
      await chooseSelectOption(manager.getByRole("dialog").getByRole("combobox"), { value: second.id });
      await manager.getByTestId("sales-lead-action-note").fill("测试转派");
      await manager.getByTestId("submit-lead-assign").click();
      await expect(manager.getByRole("dialog")).toHaveCount(0);
      expect(proof(inquiry.id).lead_owner).toBe(second.id);
      await expect(sale.getByRole("dialog")).toHaveCount(0, { timeout: 25_000 });
      await expect(sale.locator("body")).not.toContainText(inquiry.contact);
      await peer.reload();
      await source(peer, inquiry).click();
      await peer.getByRole("button", { name: /^我的线索/ }).click();
      await openDetail(peer, inquiry, true);
      await closeDetail(peer);
    });
    await test.step("到期撤销详情及客户表单权限，跨来源累计超过五条仍能领取国际站线索", async () => {
      await sale.reload();
      const fifth = await claim(sale, sample, first.id);
      await row(sale, sample).getByTestId("convert-lead-" + sample.id).click();
      await expect(sale.getByTestId("submit-lead-customer")).toBeEnabled();
      expireCurrentClaim(sample, fifth.assignment_id, first.id);
      await expect(sale.getByRole("dialog")).toHaveCount(0, { timeout: 25_000 });
      await expect(sale.locator("body")).not.toContainText(sample.contact);
      await sale.getByRole("button", { name: /^线索大厅/ }).click();
      await openDetail(sale, sample, false);
      await closeDetail(sale);
      await claim(sale, purchased, first.id);
    });
    expect(errors).toEqual([]);
  });
});

// 退回释放名额，历史仍保留。独立读取当天各周期和结束人，不用当前持有量反推操作。
function readDailyClaims(owner: string) {
  return readLocalPostgresRows<{ id: string; source_kind: SourceCase["kind"]; ended_reason: string | null;
    ended_by_user_id: string | null }>(`
    select a.id, l.source_kind, a.ended_reason, a.ended_by_user_id from public.sales_lead_assignments a
    join public.sales_leads l on l.id=a.lead_id
    where a.assignee_user_id=${quote(owner)}
      and a.claimed_at >= (date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')
      and a.claimed_at < ((date_trunc('day',now() at time zone 'Asia/Shanghai')+interval '1 day') at time zone 'Asia/Shanghai')
    order by a.claimed_at, a.id`);
}

async function expectLimitReached(page: Page, target: SourceCase) {
  const before = proof(target.id);
  const response = page.waitForResponse(res => res.url().endsWith("/rpc/claim_sales_lead")
    && res.request().method() === "POST" && res.request().postDataJSON().p_lead_id === target.id);
  await row(page, target).getByTestId("claim-lead-" + target.id).click();
  const rejected = await response;
  expect(rejected.ok()).toBe(false);
  expect(await rejected.json()).toMatchObject({ message: "sales_lead_daily_limit_reached" });
  await expect(page.getByText("该负责人今天已达到此来源的领取上限。", { exact: true })).toBeVisible();
  expect(proof(target.id)).toEqual(before);
}

async function checkReturnRules(page: Page) {
  for (const locale of ["en", "zh"]) {
    await page.context().addCookies([{ name: "bs-locale", url: new URL(page.url()).origin, value: locale }]);
    await page.reload();
    const rules = page.getByTestId("sales-lead-rules");
    await rules.locator("summary").click();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await expect(rules.locator("p")).toBeVisible();
      await expect(rules.locator("p")).toContainText(locale === "zh"
        ? "本人在认领当天主动退回，原来源恢复 1 个名额。"
        : "If you return a lead on the day you claim it, you get one slot back for that source.");
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await rules.locator("summary").click();
  }
}

test("同一业务员按来源独立领取到每日上限，当天主动退回后只能再领一条", async ({ browser, baseURL }) => {
  test.setTimeout(420_000);
  const limits = { discord: 1, legacy: 5, partner: 5 };
  expect(readLocalPostgresRows("select discord, legacy, partner from public.sales_lead_daily_limits"),
    "此用例要求专属测试库保留三类来源的默认限额").toEqual([limits]);
  await withLeadSources(browser, baseURL, async ({ first, leads, pageFor }) => {
    const page = await pageFor(first);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.name));
    page.on("console", message => {
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
        errors.push(message.text().slice(0, 100));
      }
    });
    await checkReturnRules(page);
    const hall = page.getByRole("button", { name: /^线索大厅/ });
    const expected: ReturnType<typeof readDailyClaims> = [];
    async function claimAndTrack(lead: SourceCase) {
      const claimed = await claim(page, lead, first.id);
      expect(claimed.assignment_id).toBeTruthy();
      expected.push({ id: claimed.assignment_id!, source_kind: lead.kind, ended_reason: null, ended_by_user_id: null });
      await hall.click();
    }
    for (const kind of ["discord", "legacy", "partner"] as const) {
      await test.step(kind, async () => {
        const batch = leads.filter(lead => lead.kind === kind);
        expect(batch).toHaveLength(limits[kind] + 1);
        const returned = batch[0], replacement = batch[limits[kind]];
        const firstIndex = expected.length;
        // 三个来源依次用满，国际站五个阶段共用一个上限。退回前必须先证明没有余量。
        for (const lead of batch.slice(0, limits[kind])) {
          await claimAndTrack(lead);
        }
        await expectLimitReached(page, replacement);
        expect(readDailyClaims(first.id)).toEqual(expected);

        await page.getByRole("button", { name: /^我的线索/ }).click();
        await returnToHall(page, returned);
        expected[firstIndex].ended_reason = "voluntary_return";
        expected[firstIndex].ended_by_user_id = first.id;
        await page.reload();
        await source(page, returned).click();
        await expect(row(page, returned).getByTestId("claim-lead-" + returned.id)).toBeVisible();
        expect(readDailyClaims(first.id)).toEqual(expected);

        // 改领另一条后再领回原线索须被拒绝，历史周期与其他来源均不变。
        await claimAndTrack(replacement);
        await expectLimitReached(page, returned);
        await page.reload();
        await source(page, returned).click();
        await expect(row(page, returned).getByTestId("claim-lead-" + returned.id)).toBeVisible();
        await page.getByRole("button", { name: /^我的线索/ }).click();
        await expect(row(page, replacement)).toContainText(replacement.contact);
        expect(readDailyClaims(first.id)).toEqual(expected);
        await hall.click();
      });
    }
    expect(expected.filter(item => item.ended_reason === null)).toHaveLength(11);
    expect(expected.filter(item => item.ended_reason === "voluntary_return")).toHaveLength(3);
    expect(errors).toEqual([]);
  }, { testDailyLimits: true });
});
