import assert from "node:assert/strict";
import test from "node:test";
import { inventorySalesSelection } from "../../lib/customer-inventory-salespeople.ts";

const account = (user_id, role, status = "active") => ({
  user_id, role, status, name: user_id, email: null,
});
const profiles = [
  account("admin", "administrator"), account("finance", "finance"), account("customer", "client"),
  account("retired", "salesman", "disabled"), account("unknown", "salesman", null),
  account("one", "salesman"), account("two", "salesman"),
];

test("inventory order creation uses only an active salesperson, never the first arbitrary account", () => {
  for (const operator of ["admin", "finance", "retired", null]) {
    const { options, value } = inventorySalesSelection(profiles, operator);
    assert.deepEqual(options.map((item) => item.value), ["one", "two"]);
    assert.equal(value, null);
  }
  assert.equal(inventorySalesSelection(profiles, "two").value, "two");
  assert.equal(inventorySalesSelection(profiles, "admin", "two").value, "two");
});

test("editing preserves the original choice and never silently replaces a former salesperson", () => {
  assert.equal(inventorySalesSelection(profiles, "two").value, "two");
  const before = structuredClone(profiles);
  for (const legacy of ["admin", "retired", "missing"]) {
    const unavailable = inventorySalesSelection(profiles, legacy);
    assert.equal(unavailable.value, null);
    assert.equal(unavailable.preferredAvailable, false);
    assert.equal(inventorySalesSelection(profiles, legacy, "one").value, "one");
  }
  assert.deepEqual(profiles, before);
});

test("an empty directory or stale selection cannot supply an invalid id", () => {
  assert.deepEqual(inventorySalesSelection([], "admin"), {
    options: [], value: null, preferredAvailable: false,
  });
  for (const choice of ["retired", "admin", "", "unknown", "missing"]) {
    assert.equal(inventorySalesSelection(profiles, "two", choice).value, null);
  }
});
