import type { SupabaseClient } from "@supabase/supabase-js";
import { withRequestTimeout } from "./request-timeout";
import type { CommissionAction } from "./wholesale-commission-state";

export async function settlePendingWholesaleCommission(
  supabase: SupabaseClient,
  action: CommissionAction,
) {
  const orderId = action.kind === "assign" ? action.order.id : action.commission.order_id;
  const { data: receipt, error: writeError } = await withRequestTimeout(
    action.kind === "assign"
      ? supabase.rpc("assign_missing_order_salesperson", {
          p_order: orderId,
          p_salesperson: action.salesperson,
          p_version: action.order.updated_at,
        })
      : supabase.rpc("settle_wholesale_commission", {
          p_id: action.commission.id,
          p_request: action.request,
          p_beneficiary: action.commission.beneficiary_user_id,
          p_amount: action.commission.commission_amount_rmb,
          p_version: action.commission.calculated_at,
        }),
  ).catch(() => ({ data: null, error: null }));
  const read = await withRequestTimeout(
    supabase
      .from("wholesale_commissions")
      .select(
        "id,status,settled_at,settled_by_user_id,settlement_request_id,commission_amount_rmb,beneficiary_user_id",
      )
      .eq("order_id", orderId)
      .maybeSingle(),
  ).catch(() => null);
  const row = read?.data;
  if (!row || read?.error) return "unconfirmed";
  if (action.kind === "assign") {
    if (
      receipt === orderId &&
      row.status === "pending" &&
      row.beneficiary_user_id === action.salesperson
    )
      return "assigned";
  } else if (
    row.id === action.commission.id &&
    row.status === "settled" &&
    row.settled_at &&
    row.settled_by_user_id &&
    row.settlement_request_id === action.request &&
    Number(row.commission_amount_rmb) === Number(action.commission.commission_amount_rmb) &&
    row.beneficiary_user_id === action.commission.beneficiary_user_id
  )
    return "confirmed";
  return writeError || row.status !== "pending" ? "changed" : "unconfirmed";
}
