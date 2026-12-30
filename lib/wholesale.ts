import type { SupabaseClient } from "@supabase/supabase-js";
import { getWholesaleOrderAssessmentSample } from "./wholesale-order-assessment-sample";

import type { AppRole } from "./auth-routing";
import { getClientBusinessCandidates } from "./client-business-access";
import {
  type CommissionRuleSetting,
} from "./commission-settings";
import { getWholesaleCommissionPageRows } from "./wholesale-commission-page";
import { getWholesaleCommissionBoards } from "./wholesale-commission-boards";
import { getWholesaleCustomers, queryWholesaleRows as queryRows } from "./wholesale-row-queries";
import { getCurrentSessionContext } from "./current-session-context";
import { getExchangeRates, type ExchangeRateRow } from "./exchange-rates";
import { getDefaultOrderDateRange } from "./order-date-range";
import {
  getDefaultWholesaleLogisticsFilters,
  getInitialWholesaleLogisticsData,
  type WholesaleReferralWaybillCount,
} from "./wholesale-logistics-page";
import { scopeWholesaleRows } from "./wholesale-scope";
import { getWholesaleRoleCapabilities } from "./wholesale-role-permissions";
import {
  type WholesaleReferralCommissionRow,
} from "./wholesale-referral-commissions";
import {
  getWholesaleOrderPage,
  type WholesaleOrderFilters,
} from "./wholesale-order-page";
import {
  getWholesaleProfiles,
  getWholesaleProfilesWithCandidates,
} from "./wholesale-profiles";
import type { WorkspaceWholesaleSectionKey } from "./workspace-config";
import type {
  WholesaleCommission,
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleOrderChangeLog,
  WholesaleOrderSettlement,
  WholesalePageData,
  WholesaleProfile,
  WholesaleReferral,
} from "./wholesale-types";

export * from "./wholesale-types";

export async function getWholesalePageData(
  supabase: SupabaseClient,
  section: WorkspaceWholesaleSectionKey,
  options?: {
    orderFilters?: WholesaleOrderFilters;
    orderSampleSize?: number;
  },
): Promise<WholesalePageData> {
  const sessionContext = await getCurrentSessionContext(supabase);
  const currentRole = sessionContext.role;
  const currentUserId = sessionContext.user?.id ?? null;
  const baseData = createEmptyWholesalePageData({
    currentRole,
    currentUserId,
    section,
  });

  if (section === "orders") {
    const filters = options?.orderFilters ?? getInitialWholesaleOrderFilters();
    const [customers, profiles, exchangeRates, orderPageResult] =
      await Promise.all([
        getWholesaleCustomers(supabase),
        getWholesaleProfiles(supabase, false),
        getExchangeRates(supabase),
        getWholesaleOrderPage(supabase, filters)
          .then((page) => ({ error: null, page }))
          .catch((error: unknown) => ({
            error:
              error instanceof Error
                ? error.message
                : "批发订单暂时没有加载成功，请稍后重试。",
            page: null,
          })),
      ]);

    const orderPage = orderPageResult.page && options?.orderSampleSize
      ? await getWholesaleOrderAssessmentSample(supabase, filters, orderPageResult.page, options.orderSampleSize)
      : orderPageResult.page;

    return {
      ...baseData,
      customers,
      exchangeRates,
      orderChangeLogs: orderPage?.orderChangeLogs ?? [],
      orderPage,
      orderPageError: orderPageResult.error,
      // 订单列表会按当前角色裁剪内部字段；只有具备内部查看权限时，其他批发板块才接收完整订单。
      orders: orderPage?.canViewInternalFields
        ? (orderPage.orders as WholesaleOrder[])
        : [],
      orderSettlements: orderPage?.orderSettlements ?? [],
      profiles,
    };
  }

  if (section === "logistics") {
    const logisticsFilters = getDefaultWholesaleLogisticsFilters(
      currentRole,
      currentUserId,
    );
    const [customers, profiles, logisticsData] = await Promise.all([
      getWholesaleCustomers(supabase),
      getWholesaleProfiles(supabase, false),
      getInitialWholesaleLogisticsData(supabase, logisticsFilters),
    ]);

    return {
      ...baseData,
      ...logisticsData,
      customers,
      logisticsFilters,
      profiles,
    };
  }

  const rows = await getWholesaleSectionRows(supabase, section, currentRole);
  const scopedRows = scopeWholesaleRows({
    ...rows,
    currentRole,
    currentUserId,
  });

  return {
    ...baseData,
    businessAddCandidates: rows.businessAddCandidates,
    businessAddCandidatesUnavailable: rows.businessAddCandidatesUnavailable,
    commissionBoardErrors: rows.commissionBoardErrors,
    commissionPageError: rows.commissionPageError,
    commissionRuleSettings: rows.commissionRuleSettings,
    exchangeRates: rows.exchangeRates,
    ...scopedRows,
    // 推荐佣金的 RPC 已按调用者 RLS 裁剪；页面必须拿到查询结果，不能回落为空数组。
    referralCommissionRows: rows.referralCommissionRows,
  };
}

type WholesaleSectionRows = Pick<WholesalePageData, "businessAddCandidates" | "businessAddCandidatesUnavailable"> & {
  commissionBoardErrors: WholesalePageData["commissionBoardErrors"];
  commissionPageError: string | null;
  commissionRuleSettings: CommissionRuleSetting[];
  commissions: WholesaleCommission[];
  customers: WholesaleCustomer[];
  exchangeRates: ExchangeRateRow[];
  referralWaybillCounts: WholesaleReferralWaybillCount[];
  referralCommissionRows: WholesaleReferralCommissionRow[];
  orderChangeLogs: WholesaleOrderChangeLog[];
  orderSettlements: WholesaleOrderSettlement[];
  orders: WholesaleOrder[];
  profiles: WholesaleProfile[];
  referrals: WholesaleReferral[];
  registeredCandidates: WholesaleProfile[];
};

async function getWholesaleSectionRows(
  supabase: SupabaseClient,
  section: WorkspaceWholesaleSectionKey,
  currentRole: AppRole | null,
): Promise<WholesaleSectionRows> {
  const rows = createEmptyWholesaleSectionRows();

  if (section === "customers") {
    const [customers, profileResult, businessCandidates] = await Promise.all([
      getWholesaleCustomers(supabase),
      getWholesaleProfilesWithCandidates(supabase, true),
      // 开通业务检查授权是否启用，关联档案检查客户是否已有档案，两份名单不能共用。
      currentRole === "administrator"
        ? getClientBusinessCandidates(supabase, "wholesale").catch(() => null)
        : Promise.resolve([]),
    ]);

    return {
      ...rows, customers, ...profileResult,
      businessAddCandidates: businessCandidates ?? [],
      businessAddCandidatesUnavailable: businessCandidates === null,
    };
  }

  if (section === "people") {
    return { ...rows, profiles: await getWholesaleProfiles(supabase, false) };
  }

  if (section === "referrals") {
    const [customers, referrals, clientRoles] = await Promise.all([
      getWholesaleCustomers(supabase),
      queryRows<WholesaleReferral>(
        supabase
          .from("wholesale_referrals")
          .select("*")
          .order("created_at", { ascending: false }).order("id", { ascending: false }),
        "批发推荐关系",
      ),
      // 推荐关系编辑只需要核对客户身份，无需读取或传输员工、电话和邮箱。
      getWholesaleRoleCapabilities(currentRole).canManageEveryOrder
        ? queryRows<{ user_id: string }>(
            supabase.from("user_roles_data").select("user_id,user_roles!inner(role)")
              .eq("user_roles.role", "client").order("user_id"),
            "推荐客户身份",
          )
        : [],
    ]);

    const boundIds = new Set(customers.map((item) => item.registered_user_id));
    const profiles = clientRoles.filter(({ user_id }) => boundIds.has(user_id))
      .map(({ user_id }): WholesaleProfile => ({
        user_id, role: "client", name: null, email: null, phone: null, status: null, city: null,
      }));
    return { ...rows, customers, referrals, profiles };
  }

  if (section === "commission") {
    try {
      return { ...rows, ...await getWholesaleCommissionPageRows(supabase, getWholesaleCommissionBoards(currentRole)) };
    } catch {
      // 任一必要查询失败都明确报错，不能把默认空数组展示成没有业务记录。
      return { ...rows, commissionPageError: "提成与佣金暂时没有加载成功，请刷新页面后重试。" };
    }
  }

  return rows;
}

function createEmptyWholesalePageData({
  currentRole,
  currentUserId,
  section,
}: {
  currentRole: AppRole | null;
  currentUserId: string | null;
  section: WorkspaceWholesaleSectionKey;
}): WholesalePageData {
  return {
    ...createEmptyWholesaleSectionRows(),
    commissionBoards: section === "commission" ? getWholesaleCommissionBoards(currentRole) : [],
    currentRole,
    currentUserId,
    logisticsAssignments: [],
    logisticsFilters: null,
    logisticsPage: null,
    logisticsStoreOptions: [],
    orderPage: null,
    orderPageError: null,
    section,
  };
}

function createEmptyWholesaleSectionRows(): WholesaleSectionRows {
  return {
    businessAddCandidates: [],
    businessAddCandidatesUnavailable: false,
    commissionBoardErrors: {},
    commissionPageError: null,
    commissionRuleSettings: [],
    commissions: [],
    customers: [],
    exchangeRates: [],
    referralWaybillCounts: [],
    referralCommissionRows: [],
    orderChangeLogs: [],
    orderSettlements: [],
    orders: [],
    profiles: [],
    referrals: [],
    registeredCandidates: [],
  };
}

function getInitialWholesaleOrderFilters(): WholesaleOrderFilters {
  const range = getDefaultOrderDateRange();

  return {
    customerId: "",
    orderMonth: "",
    orderedFromDate: range.fromDate,
    orderedToDate: range.toDate,
    salesUserId: "",
    searchText: "",
    searchMode: "date_range",
    status: "all",
  };
}
