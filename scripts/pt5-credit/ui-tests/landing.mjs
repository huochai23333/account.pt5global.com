import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

async function expectOrder(page, positions) {
  const entries = page.getByTestId(/^credit-customer-/);
  await expect(entries).toHaveCount(positions.length);
  for (const [index, n] of positions.entries()) {
    await expect(entries.nth(index)).toHaveAttribute(
      "data-testid",
      "credit-customer-" + customer(n),
    );
    await expect(entries.nth(index)).toHaveAccessibleName(
      new RegExp("Credit Test " + n),
    );
  }
}

// Use the isolated RPC transport, never insert rows into shared fixtures.
// 7 sorts after 6 by name, but its pending work must take precedence.
function action7(db, role, action, values) {
  const { data, error } = db.dispatch(role, {
    method: "credit_action",
    params: {
      p_customer: customer(7),
      p_action: action,
      p_data: { ...values, request_id: randomUUID() },
    },
  });
  assert.equal(error, null, "Could not prepare directory case: " + action);
  return data;
}

async function checkPriority(b, db, label, { bothApplied, pending }) {
  const s = await b.open(db, {
    role: "administrator",
    lang: bothApplied ? "zh" : "en",
    width: bothApplied ? 390 : 1440,
  });
  const { page } = s;
  // With no pending work, registered applicants share the same group.
  const positions = pending || !bothApplied ? [7, 6, 9] : [6, 7, 9];
  await expectOrder(page, positions);
  await s.capture(label);
  const selected = bothApplied ? positions.slice(0, 2) : [7];
  const filtered = await queryDirectory(page, true);
  assert.deepEqual(
    filtered.rows.map((r) => r.id),
    selected.map(customer),
  );
  await expectOrder(page, selected);
  const restored = await queryDirectory(page, false);
  assert.deepEqual(
    restored.rows.map((r) => r.id),
    positions.map(customer),
  );
  const seventh = restored.rows.find((r) => r.id === customer(7));
  assert.equal(seventh.pending, pending ? 1 : 0);
  assert.equal(seventh.applied, true);
  await expectOrder(page, positions);
  await s.finish();
}

async function requestLine7(db, line) {
  const { creditAgreement, creditAgreementVersion } =
    await import("../../../lib/credit-agreement.ts");
  const id = randomUUID();
  const files = {};
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  for (const key of ["identity", "address", "signature"]) {
    const path =
      "6a000000-0000-4000-8000-000000000007/" + id + "/" + key + ".png";
    const result = db.dispatch("client7", {
      method: "upload",
      params: {
        path,
        bucket: "credit-evidence",
        type: "image/png",
        size: png.length,
        data: png.toString("base64"),
      },
    });
    assert.equal(result.error, null);
    files[key] = path;
  }
  action7(db, "client7", "apply", {
    id,
    files,
    lines: [line],
    details: {
      customer_name: "Credit Test 7",
      full_name: "Synthetic Seven",
      id_number: "TEST-7",
      birth_date: "1990-08-01",
      address: "Test Road",
      business_address: "Test Office",
      email: "credit7@example.invalid",
      phone: "+12025550187",
      ownership: "100",
      relationship: "owner",
      proof_date: db.inspect("select credit_private.today()"),
    },
    version: creditAgreementVersion,
    agreement: creditAgreement,
    accept_guarantee: true,
    accept_terms: true,
  });
  return id;
}

export async function applicationPriority(b, db) {
  const id = await requestLine7(db, "earned");
  await checkPriority(b, db, "application-pending", {
    bothApplied: false,
    pending: true,
  });
  action7(db, "finance", "review_application", { id, approved: ["earned"] });
  await checkPriority(b, db, "application-history", {
    bothApplied: false,
    pending: false,
  });
}

export async function orderPriority(b, db) {
  // Exercise all three pending states against an earlier name that already
  // has an approved application and outstanding bills, and an untouched 9.
  const id = await requestLine7(db, "stock");
  await checkPriority(b, db, "additional-line-pending", {
    bothApplied: true,
    pending: true,
  });
  action7(db, "finance", "review_application", { id, approved: ["stock"] });
  const amount = { earned: 5 };
  const draw = action7(db, "client7", "draw", {
    kind: "wholesale",
    order_id: "6d000000-0000-4000-8000-000000000006",
    requested: amount,
  });
  await checkPriority(b, db, "draw-pending", {
    bothApplied: true,
    pending: true,
  });
  action7(db, "finance", "review_draw", { id: draw.id, approved: amount });
  await checkPriority(b, db, "same-priority", {
    bothApplied: true,
    pending: false,
  });
  const { data, error } = db.dispatch("client7", {
    method: "credit_snapshot",
    params: { p_customer: customer(7) },
  });
  assert.equal(error, null);
  const invoice = data.invoices.find((item) => item.draw_id === draw.id);
  action7(db, "client7", "extend", {
    invoice_id: invoice.id,
    version: invoice.version,
    days: 7,
  });
  await checkPriority(b, db, "extension-pending", {
    bothApplied: true,
    pending: true,
  });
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
  assert.equal(result.total, 2);
  assert.deepEqual(
    result.rows.map((r) => r.id),
    [customer(6), customer(7)],
  );
  const [account] = result.rows;
  assert.equal(account.customer_type, "registered_account");
  assert.equal(account.credit_eligible, true);
  assert.equal(account.applied, true);
  assert.equal(account.limits.starter, 200);
  assert.equal(account.limits.earned, 250);
  assert.equal(account.used.stock, 0);
  await expect(row(page, 9)).toHaveCount(0);
  await expectOrder(page, [6, 7]);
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
  assert(restored.rows.some((r) => r.id === customer(9) && !r.applied));
  await expect(manual).toHaveCount(0);
  await expectOrder(page, [6, 7, 9]);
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
