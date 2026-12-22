import type { SupabaseClient } from "@supabase/supabase-js";

import type { AppRole } from "./auth-routing";
import { isWholesaleSalesRole } from "./sales-staff-roles";
import { getOperationRun, requireSucceededOperationRun } from "./operation-runs";
import {
  getDefaultOrderDateRange,
  normalizeOrderDateRange,
  type OrderSearchMode,
} from "./order-date-range";

export type WholesaleLogisticsCostState = "all" | "missing" | "recorded";

export type WholesaleLogisticsFilters = {
  costState: WholesaleLogisticsCostState;
  fromDate: string;
  salesUserId: string;
  searchText: string;
  searchMode: OrderSearchMode;
  storeName: string;
  toDate: string;
};

export type WholesaleLogisticsRecord = {
  assignment_id: string | null;
  customer_id: string | null;
  /** 内容最后变化与成功观测是两个时间；重复核对只推进 last_synced_at。 */
  data_changed_at: string;
  id: string;
  last_mile_tracking_number: string | null;
  last_synced_at: string;
  logistics_provider: string | null;
  logistics_status: string | null;
  order_created_at: string | null;
  order_source_last_seen_at: string;
  package_number: string;
  sales_user_id: string | null;
  shipping_cost: number | null;
  shipping_cost_updated_at: string | null;
  shipping_source_last_seen_at: string | null;
  shipping_currency: string | null;
  source_order_id: number;
  source_system: string;
  store_name: string | null;
  tracking_number: string | null;
  tracking_updated_at: string | null;
  tracking_source_last_seen_at: string | null;
};

export type WholesaleLogisticsPage = {
  lastUpdatedAt: string | null;
  missingCostCount: number;
  recordedCostCount: number;
  rows: WholesaleLogisticsRecord[];
  totalCount: number;
  totalsByCurrency: Record<string, number>;
};

export type WholesaleLogisticsStoreOption = {
  latest_order_at: string | null;
  order_count: number;
  store_name: string;
};

export type WholesaleLogisticsStoreAssignment = {
  created_at: string;
  created_by_user_id: string | null;
  customer_id: string | null;
  effective_from: string | null;
  effective_to: string | null;
  id: string;
  sales_user_id: string;
  store_name: string;
  store_name_normalized: string;
  updated_at: string;
  updated_by_user_id: string | null;
};

export type WholesaleReferralWaybillCount = {
  customer_id: string;
  month_key: string;
  waybill_count: number;
};

export const WHOLESALE_LOGISTICS_PAGE_SIZE = 20;

/** 默认显示最近 30 天；业务员进入时只看自己，管理员和财务默认查看全部。 */
export function getDefaultWholesaleLogisticsFilters(
  role: AppRole | null,
  currentUserId: string | null,
): WholesaleLogisticsFilters {
  const range = getDefaultOrderDateRange();

  return {
    costState: "all",
    fromDate: range.fromDate,
    salesUserId: isWholesaleSalesRole(role) && currentUserId ? currentUserId : "all",
    searchText: "",
    searchMode: "date_range",
    storeName: "",
    toDate: range.toDate,
  };
}

/** 物流首屏只读取归档列表、真实店铺候选和归属历史，不再读取批发订单。 */
export async function getInitialWholesaleLogisticsData(
  supabase: SupabaseClient,
  filters: WholesaleLogisticsFilters,
) {
  const [page, assignmentsResult, storeOptionsResult] = await Promise.all([
    getWholesaleLogisticsPage(supabase, filters),
    supabase
      .from("wholesale_logistics_store_assignments")
      .select("*")
      .order("store_name", { ascending: true })
      .order("effective_from", { ascending: false, nullsFirst: true }),
    supabase.rpc("get_wholesale_logistics_store_options"),
  ]);

  if (assignmentsResult.error) {
    throw new Error("店铺归属暂时没有加载成功，请稍后重试。", {
      cause: assignmentsResult.error,
    });
  }
  if (storeOptionsResult.error) {
    throw new Error("店铺列表暂时没有加载成功，请稍后重试。", {
      cause: storeOptionsResult.error,
    });
  }

  return {
    logisticsAssignments:
      (assignmentsResult.data ?? []) as WholesaleLogisticsStoreAssignment[],
    logisticsPage: page,
    logisticsStoreOptions:
      (storeOptionsResult.data ?? []) as WholesaleLogisticsStoreOption[],
  };
}

/** 筛选、统计和页码都由数据库处理，浏览器只显示当前页的 20 条记录。 */
export async function getWholesaleLogisticsPage(
  supabase: SupabaseClient,
  filters: WholesaleLogisticsFilters,
  page = 1,
): Promise<WholesaleLogisticsPage> {
  const dateRange = normalizeOrderDateRange({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
  });
  const { data, error } = await supabase.rpc("get_wholesale_logistics_page", {
    p_page: page,
    p_filters: {
      ...filters,
      fromDate: dateRange.fromDate,
      searchText: filters.searchText.trim(),
      toDate: dateRange.toDate,
    },
  });

  if (error) {
    throw new Error("物流记录暂时没有加载成功，请稍后重试。", {
      cause: error,
    });
  }

  const result = readRecord(data);
  if (!result || !Array.isArray(result.rows)) {
    throw new Error("物流记录暂时没有加载成功，请稍后重试。");
  }

  return {
    lastUpdatedAt:
      typeof result.lastUpdatedAt === "string" ? result.lastUpdatedAt : null,
    missingCostCount: readNumber(result.missingCostCount),
    recordedCostCount: readNumber(result.recordedCostCount),
    rows: result.rows as WholesaleLogisticsRecord[],
    totalCount: readNumber(result.totalCount),
    totalsByCurrency: readCurrencyTotals(result.totalsByCurrency),
  };
}

export async function getWholesaleReferralWaybillCounts(
  supabase: SupabaseClient,
) {
  const { data, error } = await supabase.rpc(
    "get_wholesale_referral_waybill_monthly_counts",
  );

  if (error) {
    throw new Error("客户物流奖励暂时没有加载成功，请稍后重试。", {
      cause: error,
    });
  }

  return (data ?? []) as WholesaleReferralWaybillCount[];
}

/** 页面打开后请求一次增量更新；失败不会清空已经归档的历史数据。 */
export async function requestWholesaleLogisticsRefresh(
  supabase: SupabaseClient,
) {
  const { data, error } = await supabase.functions.invoke("wholesale-logistics-sync", {
    body: { trigger: "page" },
  });

  if (error) {
    throw new Error("最新物流数据暂时没有更新成功，请稍后重试。", {
      cause: error,
    });
  }

  const receipt = readRecord(data);
  if (
    !receipt
    || typeof receipt.operationId !== "string"
    || (receipt.operationStatus !== "succeeded"
      && receipt.operationStatus !== "skipped")
  ) {
    throw new Error("最新物流数据仍在确认中，请稍后刷新当前页面查看。");
  }

  // 响应只用于定位运行编号；再次读取账本，避免将已排队、部分完成或伪成功响应当成完成。
  const run = await getOperationRun(supabase, receipt.operationId);
  if (run.operationKey !== "wholesale-logistics-sync") {
    throw new Error("最新物流数据仍在确认中，请稍后刷新当前页面查看。");
  }
  if (receipt.operationStatus === "succeeded") {
    requireSucceededOperationRun(run, "最新物流数据尚未全部更新，请稍后查看。");
    if (run.resultProof.completed !== true) {
      throw new Error("最新物流数据尚未全部更新，请稍后查看。");
    }
  } else if (run.status !== "skipped" || run.resultProof.reason !== "already_fresh") {
    // 另一个同步正在执行只是等待状态；页面继续展示已有档案，并保留稍后更新提示。
    throw new Error("最新物流数据正在更新，请稍后查看。");
  }

  return {
    operationId: receipt.operationId,
    status: receipt.operationStatus,
  };
}


function readCurrencyTotals(value: unknown) {
  const totals = readRecord(value);
  if (!totals) return {};

  return Object.fromEntries(
    Object.entries(totals).map(([currency, amount]) => [
      currency,
      readNumber(amount),
    ]),
  );
}

function readNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}
