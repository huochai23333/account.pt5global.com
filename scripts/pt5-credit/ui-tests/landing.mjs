import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { button } from "./application.mjs";

const customer = (n) => "6c000000-0000-4000-8000-00000000000" + n;
const applied = /^(已申请授信|Applied for credit)/i;
const all = /^(全部注册客户|All registered customers)/i;
const back = /^(返回客户列表|Back to customers)/i;
const manualId = "6f000000-0000-4000-8000-000000000001";
const row = (page, n) =>
  page.getByTestId("credit-customer-" + customer(n)).filter({ visible: true });

export async function adminDetail(page, n = 6) {
  const target = row(page, n);
  await expect(target).toHaveAccessibleName(new RegExp("Credit Test " + n));
  await target.click();
  await expect(button(page, back)).toBeVisible();
}

async function lineLabels(page) {
  const main = page.locator("main").first();
  for (const label of [
    /起步授信|Starter credit/i,
    /库存授信|Inventory credit/i,
    /累计授信|Cumulative credit/i,
  ])
    await expect(main).toContainText(label, { useInnerText: true });
}

// Inspect the actual RPC response. Hiding unqualified rows on the client
// would otherwise pass the same visual assertions.
async function queryDirectory(page, onlyApplied, search) {
  const response = page.waitForResponse((r) => {
    if (r.request().method() !== "POST") return false;
    const call = r.request().postDataJSON();
    return (
      call.method === "credit_directory" &&
      call.params.p_applied === onlyApplied &&
      call.params.p_search === (search ?? "")
    );
  });
  if (search === undefined)
    await button(page, onlyApplied ? applied : all).click();
  else await page.getByRole("searchbox").fill(search);
  const { data, error } = await (await response).json();
  assert.equal(error, null);
  assert(
    data.rows.every(
      (r) =>
        r.customer_type === "registered_account" && r.credit_eligible === true,
    ),
  );
  return data;
}

export async function directory(b, db, lang, width) {
  const s = await b.open(db, { role: "administrator", lang, width });
  const { page } = s;
  await expect(button(page, all)).toBeVisible();
  await expect(button(page, applied)).toBeVisible();
  await expect(row(page, 6)).toBeVisible();
  await expect(row(page, 7)).toBeVisible();
  await lineLabels(page);
  const manual = page.getByTestId("credit-customer-" + manualId);
  await expect(manual).toHaveCount(0);
  await expect(page.getByText("Manual 01", { exact: true })).toHaveCount(0);
  const categoryText = page.getByText(
    /客户类别|已注册账号|Customer type|Registered account/i,
  );
  await expect(categoryText).toHaveCount(0);
  await s.capture("all-customers");
  const missing = await queryDirectory(page, false, "Manual 01");
  assert.equal(missing.total, 0);
  assert.deepEqual(missing.rows, []);
  await expect(
    page.getByText(
      lang === "zh" ? "没有符合条件的客户" : "No matching customers",
    ),
  ).toBeVisible();
  await expect(page.getByTestId(/^credit-customer-/)).toHaveCount(0);
  await s.capture("manual-excluded");
  const registered = await queryDirectory(page, false, "");
  await expect(row(page, 6)).toBeVisible();
  await expect(row(page, 7)).toBeVisible();
  await expect(manual).toHaveCount(0);
  await expect(page.getByTestId(/^credit-customer-/)).toHaveCount(
    registered.rows.length,
  );
  const result = await queryDirectory(page, true);
  assert.equal(result.total, 1);
  assert.deepEqual(
    result.rows.map((r) => r.id),
    [customer(6)],
  );
  const [account] = result.rows;
  assert.equal(account.customer_type, "registered_account");
  assert.equal(account.credit_eligible, true);
  assert.equal(account.applied, true);
  assert.equal(account.limits.starter, 200);
  assert.equal(account.limits.earned, 250);
  assert.equal(account.used.stock, 0);
  await expect(row(page, 7)).toHaveCount(0);
  await expect(row(page, 6)).toBeVisible();
  await expect(manual).toHaveCount(0);
  await expect(categoryText).toHaveCount(0);
  await lineLabels(page);
  for (const amount of [/\b200(?:\.00)?\b/, /\b250(?:\.00)?\b/]) {
    await expect(page.locator("main").first()).toContainText(amount, {
      useInnerText: true,
    });
  }
  await s.capture("applied-only");
  const restored = await queryDirectory(page, false);
  assert.equal(restored.total, registered.total);
  assert(restored.rows.some((r) => r.id === customer(7) && !r.applied));
  await expect(manual).toHaveCount(0);
  await expect(row(page, 7)).toBeVisible();
  await expect(categoryText).toHaveCount(0);
  await adminDetail(page);
  await expect(
    page.getByRole("heading", { name: "Credit Test 6" }),
  ).toBeVisible();
  await button(page, back).click();
  await expect(row(page, 6)).toBeVisible();
  await s.finish();
}

export async function clientHome(b, db, lang, width) {
  const s = await b.open(db, { role: "client", lang, width });
  const { page } = s;
  // The first visit is between wholesale request and approval. The second
  // follows approval. Neither visit should require opening the Order tab.
  await expect(
    page.getByRole("heading", { name: /^(已用信订单|Orders using credit)/i }),
  ).toBeVisible();
  await lineLabels(page);
  await expect(button(page, applied)).toHaveCount(0);
  await expect(button(page, all)).toHaveCount(0);
  await expect(page.getByTestId(/^credit-customer-/)).toHaveCount(0);
  await expect(
    page.getByRole("searchbox", { name: /客户|customer/i }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: /^(客户|Customer)$/i }),
  ).toHaveCount(0);
  const authorized = db
    .inspect(
      "select order_number from credit_private.draws where status='approved' and customer_id='" +
        customer(6) +
        "' order by order_number",
    )
    .split(/\r?\n/);
  const articles = page.getByRole("article");
  await expect(articles).toHaveCount(authorized.length);
  for (const number of authorized)
    await expect(articles.filter({ hasText: number })).toBeVisible();
  await expect(articles.filter({ hasText: /待审批|Pending/i })).toHaveCount(0);
  await s.capture("approved-order-list");
  await s.finish();
}
