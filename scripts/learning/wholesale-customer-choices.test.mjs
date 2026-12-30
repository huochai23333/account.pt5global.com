import assert from "node:assert/strict";
import test from "node:test";
import { getCustomerChoices } from "../../lib/wholesale-customer-choices.ts";

const profiles = ["client", "administrator", "operator", "manager", "salesman", "finance", null]
  .map((role, index) => ({ user_id: String(index), role }));
const directory = [
  { id: "manual", customer_kind: "sales_created", registered_user_id: null },
  { id: "unlinked", customer_kind: "registered_account", registered_user_id: null },
  { id: "unknown", customer_kind: "registered_account", registered_user_id: "missing" },
  { id: "converted", customer_kind: "sales_created", registered_user_id: "4" },
  ...profiles.map(({ user_id }) => ({
    id: user_id, customer_kind: "registered_account", registered_user_id: user_id,
  })),
];

test("批发客户仅保留未绑定的手建客户和现职客户，库存仅保留后者", () => {
  const original = structuredClone(directory);
  const byId = new Map(profiles.map((p) => [p.user_id, p]));
  for (const people of [profiles, byId]) {
    assert.deepEqual(getCustomerChoices(directory, people).map((row) => row.id), ["manual", "0"]);
    assert.deepEqual(getCustomerChoices(directory, people, true).map((row) => row.id), ["0"]);
  }
  assert.deepEqual(directory, original);
});

test("身份缺失或变更时，历史档案仍可读，候选人按最新身份重算", () => {
  const changed = profiles.map((p) => p.role === "client" ? { ...p, role: "finance" } : p);
  assert.deepEqual(getCustomerChoices(directory, changed, true), []);
  assert.deepEqual(getCustomerChoices(directory, []), [directory[0]]);
  assert.equal(directory.find((row) => row.id === "0")?.registered_user_id, "0");
});
