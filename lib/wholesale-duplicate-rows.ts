import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CheckCommission, CheckCustomer, CheckOrder, CheckRelease, CheckSettlement, DuplicateData,
} from "./wholesale-duplicate-checks";
import { queryWholesaleRows } from "./wholesale-row-queries";
import { withRequestTimeout } from "./request-timeout";

// 分页列表无法覆盖筛选外的旧单。只读核对所需列，保持当前会话的 RLS。
function readOrders(client: SupabaseClient) {
  return queryWholesaleRows<CheckOrder>(
    client.from("wholesale_orders")
      .select("id,order_number,order_month,customer_id,sales_user_id,customer_payment_currency,customer_payment_amount,small_order_count,status,product_purchase_amount,packing_fee,international_shipping_fee,other_fee,referral_commission_fee")
      .order("id"), "批发订单",
  );
}

// 只供有权补录和结算业务员提成的管理员在提交前复核。
export async function readCommissionChecks(client: SupabaseClient, customers: CheckCustomer[]): Promise<DuplicateData> {
  const [orders, commissions] = await withRequestTimeout(Promise.all([
    readOrders(client),
    queryWholesaleRows<CheckCommission>(
      client.from("wholesale_commissions")
        .select("id,order_id,status,commission_amount_rmb,beneficiary_user_id,commission_basis_amount_rmb,commission_rate,commission_basis,calculated_at")
        .order("id"), "批发提成",
    ),
  ]), { timeoutMs: 12_000 });
  return { orders, commissions, customers, orderSettlements: [], releases: [] };
}

export async function readDuplicateRows(client: SupabaseClient): Promise<DuplicateData> {
  const [orders, orderSettlements, releases, customers] = await withRequestTimeout(Promise.all([
    readOrders(client),
    queryWholesaleRows<CheckSettlement>(
      client.from("wholesale_order_settlements")
        .select("id,order_id,settled_on,settlement_amount,source_settlement_release_id")
        .order("id"), "订单结汇",
    ),
    queryWholesaleRows<CheckRelease>(
      client.from("wholesale_settlement_releases")
        .select("id,customer_id,allocation_customer_id,customer_name,received_on,release_currency,release_amount,status")
        .neq("status", "cancelled").order("id"), "收款发布",
    ),
    queryWholesaleRows<CheckCustomer>(
      client.from("wholesale_customers").select("id,unique_name,other_names").order("id"), "客户名称",
    ),
  ]), { timeoutMs: 12_000 });
  return { orders, orderSettlements, releases, customers };
}
