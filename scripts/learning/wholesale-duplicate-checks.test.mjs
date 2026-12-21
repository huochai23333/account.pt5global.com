import assert from "node:assert/strict";
import test from "node:test";
import {
  checkDuplicates, findDirectMatches, findOrderMatches, findReleaseMatches, unlinkedReleaseCount,
} from "../../lib/wholesale-duplicate-checks.ts";

const customer = { id: "buyer", unique_name: "Sample Shop", other_names: ["Sample", "SAMPLE"] };
const order = (id, overrides = {}) => ({
  id, order_number: "No-" + id, order_month: "2025-03-01", status: "settled",
  customer_id: customer.id, customer_payment_currency: "USD", customer_payment_amount: 72.13,
  small_order_count: 3, product_purchase_amount: 27.12, packing_fee: 9,
  international_shipping_fee: 3, other_fee: 2.34, referral_commission_fee: 0,
  ...overrides,
});
const commission = (id, overrides = {}) => ({
  id: "commission-" + id, order_id: id, beneficiary_user_id: "sales",
  status: "pending", commission_amount_rmb: 9.12, ...overrides,
});
const settlement = (id, release = null, amount = 72.13) => ({
  id: "settlement-" + id, order_id: id, settlement_amount: amount,
  source_settlement_release_id: release, settled_on: "2025-04-05",
});
const release = (overrides = {}) => ({
  id: "receipt", customer_id: customer.id, customer_name: customer.unique_name,
  received_on: "2025-03-29", allocation_customer_id: null, release_amount: 72.13,
  release_currency: "USD", status: "allocated", ...overrides,
});
const fixture = (overrides = {}) => ({
  customers: [customer],
  orders: [order("a"), order("b")],
  orderSettlements: [settlement("a"), settlement("b", "receipt")],
  releases: [release()],
  commissions: [commission("a"), commission("b", { beneficiary_user_id: null })],
  ...overrides,
});
const ids = (rows) => rows.map((value) => value.id);
const noRisks = { orders: [], receipts: [], commissions: [] };

test("only unresolved active receipts count as incomplete, direct IDs take priority", () => {
  const data = fixture({
    customers: [customer, { id: "another", unique_name: "Sample", other_names: [] }],
    releases: [
      release({ customer_id: null, customer_name: "Sample" }),
      release({ customer_id: null, customer_name: "Unknown" }),
      release({ customer_id: null, customer_name: "Sample Shop" }),
      release({ customer_id: null, customer_name: "Sample", allocation_customer_id: "buyer" }),
      release({ customer_id: null, customer_name: "Unknown", status: "cancelled" }),
    ],
  });
  assert.equal(unlinkedReleaseCount(data), 2);
});

test("same business in two orders, direct settlement and published allocation, one unassigned commission", () => {
  const data = fixture();
  const before = structuredClone(data);
  const report = checkDuplicates(data);
  assert.deepEqual(report.orders, [{ items: data.orders }]);
  assert.deepEqual(report.commissions, [{ items: data.orders.map((order, i) => ({
    order, commission: data.commissions[i],
  })) }]);
  assert.deepEqual(report.receipts, [{
    order: data.orders[0], direct: data.orderSettlements[0], release: data.releases[0],
    allocatedOrders: [data.orders[1]],
  }]);
  assert.deepEqual(checkDuplicates(data), report);
  assert.deepEqual(data, before);
});

test("reversed allocation removed from settlements and order cleared to zero produce no false positive", () => {
  const data = fixture({
    orders: [order("a", { status: "unsettled", customer_payment_amount: 0 }), order("b")],
    orderSettlements: [settlement("b", "receipt")],
    allocations: [{ release_id: "receipt", order_id: "a", status: "reversed" }],
  });
  assert.deepEqual(checkDuplicates(data), noRisks);
  assert.deepEqual(findDirectMatches(data, release()), []);
});

test("one group per signature across months, no pairing explosion and edits exclude their own row", () => {
  const orders = [
    order("a"), order("b", { order_month: "2026-02-01", status: "unsettled" }),
    order("c", { customer_payment_currency: " usd " }),
  ];
  const data = fixture({ orders });
  const { id, packing_fee, ...draft } = orders[0];
  assert.deepEqual(ids(findOrderMatches(data, draft)), ["a", "b", "c"]);
  assert.deepEqual(ids(findOrderMatches(data, { id, ...draft })), ["b", "c"]);
  assert.deepEqual(checkDuplicates(data).orders, [{ items: orders }]);
  assert.deepEqual(checkDuplicates(fixture({ orders: [order("a"), order("a")] })).orders, []);
  assert.deepEqual(findOrderMatches(fixture({ orders: [order("a")] }), order("a")), []);
  assert.equal(packing_fee, draft.small_order_count * 3);
});

test("customer, currency, item count and each cost must agree at cent precision", () => {
  for (const [key, value] of Object.entries({
    customer_id: "second", customer_payment_currency: "EUR", small_order_count: 4,
    product_purchase_amount: 27.11, international_shipping_fee: 3.01, packing_fee: 9.01,
    other_fee: 2.35, referral_commission_fee: 0.01, customer_payment_amount: 72.12,
    // Missing costs cannot compare equal to a zero cost.
  })) {
    const changed = order("b", { [key]: value });
    const data = fixture({ orders: [order("a"), changed] });
    assert.deepEqual(findOrderMatches(data, order("a")), [], key);
    assert.deepEqual(checkDuplicates(data).orders, [], key);
  }
  const data = fixture({ orders: [order("b", { referral_commission_fee: null })] });
  assert.deepEqual(findOrderMatches(data, order("a")), []);
});

test("database numeric strings compare exactly, invalid or nonpositive original amounts are ignored", () => {
  const large = "999999999999.99";
  const orders = [order("a", { customer_payment_amount: large }), order("b", {
    customer_payment_amount: Number(large), international_shipping_fee: "3.00",
  })];
  assert.deepEqual(checkDuplicates(fixture({ orders })).orders, [{ items: orders }]);
  for (const amount of [0, -1, null, undefined, NaN, Infinity, "", "1,000", "2.001"]) {
    const sample = fixture({
      orders: ["a", "b"].map((id) => order(id, { customer_payment_amount: amount })),
      orderSettlements: [{ ...settlement("a"), settlement_amount: amount }],
      releases: [release({ release_amount: amount })],
    });
    assert.deepEqual(checkDuplicates(sample), noRisks);
    assert.deepEqual(findOrderMatches(sample, order("c", { customer_payment_amount: amount })), []);
  }
});

test("both draft directions use original currency and each direct settlement, independent of accounting date", () => {
  const data = fixture({
    orders: [order("a", { customer_payment_amount: 112.13, status: "partial_settled" })],
    orderSettlements: [settlement("a")],
    releases: [release({ status: "pending" })],
  });
  assert.deepEqual(ids(findReleaseMatches(data, "a", 72.13)), ["receipt"]);
  assert.deepEqual(findReleaseMatches(data, "a", 112.13), []);
  assert.deepEqual(findReleaseMatches(data, "x", 72.13), []);
  assert.deepEqual(findDirectMatches(data, release()), [{
    order: data.orders[0], direct: data.orderSettlements[0],
  }]);
  assert.deepEqual(checkDuplicates(data).receipts[0].allocatedOrders, []);
  for (const different of [{ release_amount: 72.14 }, { release_currency: "CNY" }, { customer_id: "second" }]) {
    const other = release(different);
    assert.deepEqual(findDirectMatches(data, other), []);
    assert.deepEqual(checkDuplicates({ ...data, releases: [other] }).receipts, []);
  }
});

test("cancelled receipts, released settlements and unknown settlement origin do not count as direct", () => {
  const cancelled = fixture({ releases: [release({ status: "cancelled" })] });
  assert.deepEqual(checkDuplicates(cancelled).receipts, []);
  assert.deepEqual(findReleaseMatches(cancelled, "a", 72.13), []);
  const data = fixture({ orderSettlements: [
    settlement("b", "receipt"), { ...settlement("a"), source_settlement_release_id: undefined },
  ] });
  assert.deepEqual(findDirectMatches(data, release()), []);
  assert.deepEqual(checkDuplicates(data).receipts, []);
});

test("whole receipt amount checks partial allocation, lists its active orders and ignores unrelated splits", () => {
  const data = fixture({
    orders: [order("a"), order("b"), order("c")],
    orderSettlements: [
      settlement("a"), settlement("b", "receipt", 32), settlement("c", "receipt", 10),
    ],
    releases: [release({ status: "partially_allocated" })],
  });
  assert.deepEqual(ids(checkDuplicates(data).receipts[0].allocatedOrders), ["b", "c"]);
  assert.deepEqual(findReleaseMatches(data, "c", 32), []);
  assert.deepEqual(checkDuplicates({ ...data, releases: [release({ release_amount: 100 })] }).receipts, []);
});

test("an explicit customer id outranks a name, an allocation customer outranks an older binding", () => {
  const sameName = fixture({ releases: [release({ customer_id: "mismatch" })] });
  assert.deepEqual(checkDuplicates(sameName).receipts, []);
  const allocated = fixture({ releases: [
    release({ allocation_customer_id: customer.id, customer_id: "mismatch", customer_name: "old" }),
  ] });
  assert.equal(checkDuplicates(allocated).receipts.length, 1);
  assert.deepEqual(ids(findReleaseMatches(allocated, "a", 72.13)), ["receipt"]);
});

test("unbound receipt falls back to exact unique customer name or alias only, never fuzzy matching", () => {
  const unbound = (name) => release({ customer_id: null, customer_name: name });
  const data = fixture({ releases: [unbound(" sample ")] });
  assert.equal(checkDuplicates(data).receipts.length, 1);
  assert.equal(findDirectMatches(data, unbound("SAMPLE shop")).length, 1);
  for (const name of ["Sam", "Sample  Shop", "Samples", ""]) {
    assert.deepEqual(findDirectMatches(data, unbound(name)), []);
  }
  const ambiguous = { ...data, customers: [
    customer, { id: "other", unique_name: "Sample", other_names: [] },
  ] };
  assert.deepEqual(findDirectMatches(ambiguous, unbound("sample")), []);
  assert.deepEqual(findReleaseMatches(ambiguous, "a", 72.13), []);
  assert.deepEqual(checkDuplicates(ambiguous).receipts, []);
});

test("only two or more fully settled positive commissions count, even when beneficiary or payout status differs", () => {
  const data = fixture({
    orders: [order("a"), order("b"), order("c", { status: "partial_settled" })],
    commissions: [
      commission("a", { status: "settled" }),
      commission("b", { beneficiary_user_id: "other", commission_amount_rmb: 10 }),
      commission("c"),
    ],
  });
  const group = checkDuplicates(data).commissions;
  assert.equal(group.length, 1);
  assert.deepEqual(group[0].items.map((item) => item.order.id), ["a", "b"]);
  for (const change of [{ status: "cancelled" }, { commission_amount_rmb: 0 }, { commission_amount_rmb: -2 }]) {
    const commissions = [commission("a"), commission("b", change), commission("c")];
    assert.deepEqual(checkDuplicates({ ...data, commissions }).commissions, []);
  }
  assert.deepEqual(checkDuplicates({ ...data, commissions: undefined }).commissions, []);
  assert.deepEqual(checkDuplicates({ ...data, commissions: [commission("a")] }).commissions, []);
});
