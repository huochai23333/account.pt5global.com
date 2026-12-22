import type { WholesaleCommission, WholesaleOrder, WholesaleProfile } from "./wholesale-types";
import { isWholesaleSalesRole } from "./sales-staff-roles.ts";

export type CommissionAction =
  | { kind: "assign"; order: WholesaleOrder; salesperson: string }
  | { kind: "settle"; commission: WholesaleCommission; request: string };

export function commissionState(
  c: WholesaleCommission,
  order?: WholesaleOrder,
  owner?: WholesaleProfile,
) {
  if (c.status !== "pending") return c.status;
  if (!order) return "review";
  if (order.status !== "settled") return "waiting";
  const amount = Number(c.commission_amount_rmb);
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    c.customer_id !== order.customer_id ||
    c.commission_basis !== order.commission_basis ||
    Number(c.commission_basis_amount_rmb) !== Number(order.commission_basis_amount_rmb) ||
    Number(order.commission_rate) !== Number(c.commission_rate)
  )
    return "review";
  // The database stores basis in cents and rates to four decimal places.
  const base = Math.round(Number(c.commission_basis_amount_rmb) * 100);
  const rate = Math.round(Number(c.commission_rate) * 10000);
  if (
    !Number.isSafeInteger(base) ||
    !Number.isSafeInteger(rate) ||
    base < 0 ||
    rate < 0 ||
    Number((BigInt(base) * BigInt(rate) + BigInt(5000)) / BigInt(10000)) !==
      Math.round(amount * 100)
  )
    return "review";
  if (amount === 0) return "exempt";
  if (
    !c.beneficiary_user_id ||
    c.beneficiary_user_id !== order.sales_user_id ||
    owner?.user_id !== c.beneficiary_user_id ||
    owner.status !== "active" ||
    !isWholesaleSalesRole(owner.role)
  )
    return "review";
  return "pending";
}

export function commissionTotals(
  rows: WholesaleCommission[],
  state: (row: WholesaleCommission) => ReturnType<typeof commissionState>,
) {
  const totals = { pending: 0, settled: 0, review: 0 };
  for (const row of rows) {
    const key = state(row);
    if (
      Number.isFinite(Number(row.commission_amount_rmb)) &&
      (key === "pending" || key === "settled" || key === "review")
    )
      totals[key] += Math.round(Number(row.commission_amount_rmb) * 100);
  }
  return {
    pendingCommission: totals.pending / 100,
    paidCommission: totals.settled / 100,
    reviewCommission: totals.review / 100,
  };
}
