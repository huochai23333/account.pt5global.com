import { queryCompleteDashboardRows, type DashboardCollectionQuery } from "./dashboard-complete-query";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getCurrentSessionContext } from "./current-session-context";
import { normalizeCurrencyCode } from "./exchange-rate-display";
import { getLatestCnyExchangeRates } from "./exchange-rate-queries";
import type {
  CustomerInventoryAttachment,
  CustomerInventoryOrder,
  CustomerInventoryOrderItem,
  CustomerInventoryPageData,
} from "./customer-inventory-types";
import { getWholesaleProfiles } from "./wholesale-profiles";
import type { WholesaleCustomer } from "./wholesale-types";

export * from "./customer-inventory-types";

export async function getCustomerInventoryPageData(
  supabase: SupabaseClient,
): Promise<CustomerInventoryPageData> {
  const session = await getCurrentSessionContext(supabase);
  const [orders, items, attachments, customers, profiles, exchangeRates] = await Promise.all([
    queryRows<CustomerInventoryOrder>(
      supabase
        .from("customer_inventory_orders")
        .select(`
          id, order_number, customer_id, sales_user_id, purchase_amount,
          actual_payment_amount, remaining_amount, currency, payment_status,
          financial_locked, notes, revision, created_at
        `)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }),
      "库存订单",
    ),
    queryRows<CustomerInventoryOrderItem>(
      supabase
        .from("customer_inventory_order_items")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
      "库存订单商品",
    ),
    queryRows<CustomerInventoryAttachment>(
      supabase
        .from("customer_inventory_order_list_attachments")
        .select("*")
        .order("created_at", { ascending: true }).order("id", { ascending: true }),
      "库存订单附件",
    ),
    queryRows<WholesaleCustomer>(
      supabase
        .from("wholesale_customers")
        .select("*")
        .not("registered_user_id", "is", null)
        .order("created_at", { ascending: false }).order("id", { ascending: false }),
      "已注册批发客户",
    ),
    getWholesaleProfiles(supabase, false),
    getLatestCnyExchangeRates(supabase, 500),
  ]);
  const currencyOptions = Array.from(
    new Set(
      [
        "USD",
        "CNY",
        ...exchangeRates.map((row) =>
          normalizeCurrencyCode(row.original_currency),
        ),
        ...orders.map((order) => order.currency),
      ].filter(Boolean),
    ),
  ).sort((left, right) => {
    // 常用币种固定在前，其他币种按代码排序，减少每次打开表单时的查找成本。
    const priority = ["USD", "CNY"];
    const leftPriority = priority.indexOf(left);
    const rightPriority = priority.indexOf(right);
    if (leftPriority >= 0 || rightPriority >= 0) {
      return (leftPriority < 0 ? priority.length : leftPriority) -
        (rightPriority < 0 ? priority.length : rightPriority);
    }
    return left.localeCompare(right);
  });

  return {
    attachments,
    currencyOptions,
    currentRole: session.role,
    currentUserId: session.user?.id ?? null,
    customers,
    items,
    orders,
    profiles,
  };
}

async function queryRows<T>(
  query: DashboardCollectionQuery<T>,
  label: string,
): Promise<T[]> {
  const result = await queryCompleteDashboardRows(query);

  if (result.error) {
    throw new Error(`${label}暂时没有加载成功，请稍后重试。`, {
      cause: result.error,
    });
  }

  return result.data ?? [];
}
