import type { WholesaleCommission, WholesaleOrder, WholesaleProfile } from "./wholesale-types";
import type { WholesaleReferralCommissionRow } from "./wholesale-referral-commissions";
import { ORDER_DATE_TIME_ZONE } from "./order-date-range.ts";
import { isWholesaleSalesRole } from "./sales-staff-roles.ts";

export type CommissionAction =
  | { kind: "assign"; order: WholesaleOrder; salesperson: string }
  | { kind: "settle"; commission: WholesaleCommission; request: string };

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: ORDER_DATE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
});

/** 提成按系统计算时间归月，与下单日和发放日无关。无效时间只保留在未选月份的列表。 */
export function commissionCalculationMonth(row: Pick<WholesaleCommission, "calculated_at">) {
  const instant = Date.parse(row.calculated_at);
  if (!Number.isFinite(instant)) return null;
  const parts = monthFormatter.formatToParts(instant);
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

/** 按筛选出的完整月度记录统计，缺汇率或规则时不能把不完整金额当作合计。 */
export function referralMonthTotals(rows: WholesaleReferralCommissionRow[]) {
  let amountCents = 0;
  let complete = true;
  let waybills = 0;
  for (const row of rows) {
    if (row.amount === null) complete = false;
    else amountCents += Math.round(row.amount * 100);
    waybills += row.waybillCount;
  }
  return { amount: complete ? amountCents / 100 : null, waybills };
}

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
