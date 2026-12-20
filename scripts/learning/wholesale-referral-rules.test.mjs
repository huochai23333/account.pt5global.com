import assert from "node:assert/strict";
import test from "node:test";
import { blockedReferralChildren, referralErrorKey } from "../../lib/wholesale-referral-rules.ts";

function edge(parent, child) {
  return { referrer_customer_id: parent, referred_customer_id: child };
}

test("referrers cannot select themselves, any ancestor or an already referred customer", () => {
  const tree = [edge("A", "B"), edge("B", "C"), edge("X", "Y")];
  const eligible = (parent) => {
    const excluded = blockedReferralChildren(parent, tree);
    return ["A", "B", "C", "X", "Y", "Z"].filter((id) => !excluded.has(id));
  };
  assert.deepEqual(eligible("A"), ["X", "Z"]);
  assert.deepEqual(eligible("B"), ["X", "Z"]);
  assert.deepEqual(eligible("C"), ["X", "Z"]);
  assert.deepEqual(eligible("X"), ["A", "Z"]);
  assert.deepEqual(eligible("Z"), ["A", "X"]);
  assert.deepEqual([...blockedReferralChildren("A", [])], ["A"]);
});

test("check long chains and tolerate imported cycles without recursion", () => {
  const tree = Array.from({ length: 12000 }, (_, i) => edge(String(i), String(i + 1)));
  assert.equal(blockedReferralChildren("12000", tree).size, 12001);
  assert.equal(blockedReferralChildren("B", [edge("A", "B"), edge("B", "A")]).size, 2);
});

test("translate database rejections and distinguish uncertain saves", () => {
  assert.equal(referralErrorKey({ message: "wholesale_referral_cycle" }), "cycle");
  assert.equal(referralErrorKey({ code: "23514" }), "cycle");
  assert.equal(referralErrorKey({ code: "23505" }), "alreadyAssigned");
  assert.equal(referralErrorKey({ code: "42501" }), "forbidden");
  for (const code of ["23503", "40001", "40P01"]) {
    assert.equal(referralErrorKey({ code }), "changed");
  }
  assert.equal(referralErrorKey(new Error("timeout")), "unconfirmed");
});
