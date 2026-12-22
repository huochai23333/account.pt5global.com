import { test } from "node:test";
import assert from "node:assert/strict";
import { commissionState, commissionTotals } from "../lib/wholesale-commission-state.ts";
import { getWholesaleRoleCapabilities } from "../lib/wholesale-role-permissions.ts";
import { scopeWholesaleCommissions } from "../lib/wholesale-scope-related.ts";
import { wholesaleWorkspaceBusinessModule } from "../lib/workspace-wholesale-module.ts";
const seller = { role: "salesman", status: "active", user_id: "staff" };
const terms = {
  customer_id: "client",
  commission_basis: "profit",
  commission_basis_amount_rmb: 5.05,
  commission_rate: 0.1,
};
const order = { ...terms, status: "settled", sales_user_id: "staff" };
const row = {
  ...terms,
  status: "pending",
  commission_amount_rmb: 0.51,
  beneficiary_user_id: "staff",
};
test("结汇状态、受益人、金额与停用账户均参与提成分类", () => {
  assert.equal(commissionState(row, order, seller), "pending");
  for (const status of ["unsettled", "partial_settled"])
    assert.equal(commissionState(row, { ...order, status }, seller), "waiting");
  assert.equal(commissionState({ ...row, commission_amount_rmb: 0.5 }, order, seller), "review");
  assert.equal(commissionState({ ...row, beneficiary_user_id: null }, order, seller), "review");
  assert.equal(commissionState(row, order, { ...seller, status: "suspended" }), "review");
  assert.equal(
    commissionState(
      { ...row, commission_amount_rmb: 0, commission_basis_amount_rmb: 0 },
      { ...order, commission_basis_amount_rmb: 0 },
      seller,
    ),
    "exempt",
  );
});
test("业务组长继承个人业务员权限和提成资格，团队管理仅对管理员与组长开放", () => {
  const roles = wholesaleWorkspaceBusinessModule.wholesalePageVariantsByRouteSegment;
  assert.deepEqual(roles.manager, { ...roles.salesman, team: true });
  for (const [role, sections] of Object.entries(roles))
    assert.equal(Boolean(sections.team), role === "admin" || role === "manager");
  const capabilities = getWholesaleRoleCapabilities("manager");
  assert.deepEqual(capabilities, getWholesaleRoleCapabilities("salesman"));
  assert.equal(capabilities.canSettleCommission, false);
  assert.equal(capabilities.canReadFullBackoffice, false);
  const lead = { ...seller, role: "manager" };
  assert.equal(commissionState(row, order, lead), "pending");
  assert.equal(commissionState(row, order, { ...lead, status: "suspended" }), "review");
  assert.equal(commissionState(row, order, { ...lead, user_id: "other" }), "review");
});

test("业务组长能协作处理其他人的订单，但自己的提成页不含他人收益", () => {
  const mine = { ...row, order_id: "my-order" };
  const other = { ...row, order_id: "peer-order", beneficiary_user_id: "other" };
  const input = {
    commissions: [mine, other], currentUserId: "staff",
    orderIds: new Set(["my-order", "peer-order"]), customerIds: new Set([row.customer_id]),
  };
  for (const role of ["manager", "salesman"])
    assert.deepEqual(scopeWholesaleCommissions({ ...input, currentRole: role }), [mine]);
  assert.deepEqual(scopeWholesaleCommissions({ ...input, currentRole: "administrator" }), [mine, other]);
});

test("汇总隔离待核对和已发放金额，跨页按分累加", () => {
  const rows = [
    ...Array(55).fill(row),
    { ...row, beneficiary_user_id: null },
    { ...row, status: "settled" },
    { ...row, status: "cancelled" },
  ];
  assert.deepEqual(
    commissionTotals(rows, (c) => commissionState(c, order, seller)),
    { pendingCommission: 28.05, paidCommission: 0.51, reviewCommission: 0.51 },
  );
});
