import type { SupabaseClient } from "@supabase/supabase-js";

import { getCurrentSessionContext } from "./current-session-context";
import { isDailyLimits } from "./sales-lead-daily-limits";
import { isWholesaleSalesRole } from "./sales-staff-roles";
import type {
  SalesLeadBoard,
  SalesLeadDetail,
  SalesLeadPageData,
  SalesLeadSource,
  SalesLeadStage,
} from "./sales-leads-types";

export const EMPTY_COUNTS = { hall: 0, mine: 0, converted: 0, allClaimed: 0 };

/** 服务端首次加载只读取当前账号能看到的数据，页面不会先闪出越权内容再隐藏。 */
export async function getSalesLeadPageData(
  supabase: SupabaseClient,
  board: SalesLeadBoard = "hall",
): Promise<SalesLeadPageData> {
  const session = await getCurrentSessionContext(supabase);
  const hasPermission =
    session.status === "active" && (session.role === "administrator" || isWholesaleSalesRole(session.role));

  if (!hasPermission || !session.user) {
    return {
      viewerId: null,
      dailyLimits: null,
      sourceKind: "partner",
      customerStage: null,
      board,
      boardCounts: EMPTY_COUNTS,
      items: [],
      limit: 20,
      offset: 0,
      totalCount: 0,
      salespeople: [],
      syncState: null,
      recentImportRuns: [],
      canManage: false,
      hasPermission: false,
    };
  }

  return fetchSalesLeadPage(supabase, {
    viewerId: session.user.id,
    board,
    canManage: session.role === "administrator",
  });
}

export async function fetchSalesLeadPage(
  supabase: SupabaseClient,
  input: {
    viewerId: string;
    sourceKind?: SalesLeadSource;
    customerStage?: SalesLeadStage | null;
    board: SalesLeadBoard;
    canManage: boolean;
    search?: string;
    assigneeUserId?: string | null;
    pendingEmailOnly?: boolean;
    offset?: number;
  },
): Promise<SalesLeadPageData> {
  const sourceKind = input.sourceKind ?? "partner";
  const customerStage = sourceKind === "legacy" ? (input.customerStage ?? null) : null;
  const claimedBoard = input.board === "mine" || input.board === "all_claimed";
  const pendingEmailOnly = claimedBoard && input.pendingEmailOnly;
  const assignee = input.board === "all_claimed" ? input.assigneeUserId || null : null;
  if (input.board === "all_claimed" && !input.canManage) {
    throw new Error("sales_lead_board_not_allowed");
  }
  const { data, error } = await supabase.rpc("get_sales_lead_page", {
    p_source_kind: sourceKind,
    p_customer_stage: customerStage,
    p_board: input.board,
    p_search: input.search?.trim() || null,
    p_assignee_user_id: assignee,
    ...(pendingEmailOnly ? { p_pending_email_only: true } : {}),
    p_limit: 20,
    p_offset: input.offset ?? 0,
  });

  if (error) throw error;
  const value = (data ?? {}) as Partial<SalesLeadPageData>;
  if (
    value.items?.some(
      (lead) =>
        (lead.source_kind ?? "partner") !== sourceKind ||
        (customerStage && lead.customer_stage !== customerStage),
    )
  ) {
    throw new Error("sales_lead_source_kind_invalid");
  }
  if (
    value.items?.some(
      (lead) =>
        typeof lead.contacts_visible !== "boolean" ||
        (claimedBoard && (lead.status !== "claimed" || !lead.contacts_visible)) ||
        (input.board === "mine" && lead.current_assignee_user_id !== input.viewerId) ||
        (assignee && lead.current_assignee_user_id !== assignee) ||
        (!input.canManage &&
          (lead.status === "hall"
            ? lead.contacts_visible
            : lead.current_assignee_user_id !== input.viewerId)),
    )
  ) {
    throw new Error("sales_lead_read_not_allowed");
  }
  // 缺失邮件凭证字段不能当作“待发”，也不能用覆盖历史周期的联系次数代替。
  if (
    claimedBoard &&
    value.items?.some(
      (lead) => typeof lead.has_sent_email !== "boolean" || (pendingEmailOnly && lead.has_sent_email),
    )
  ) {
    throw new Error("sales_lead_email_status_invalid");
  }
  if (
    value.items?.some(
      (lead) => lead.status === "claimed" && !(Date.parse(lead.expires_at ?? "") > Date.now()),
    )
  ) {
    throw new Error("sales_lead_not_active");
  }

  return {
    viewerId: input.viewerId,
    dailyLimits: isDailyLimits(value.dailyLimits) ? value.dailyLimits : null,
    sourceKind,
    customerStage,
    board: input.board,
    boardCounts: value.boardCounts ?? EMPTY_COUNTS,
    items: value.items ?? [],
    limit: value.limit ?? 20,
    offset: value.offset ?? 0,
    totalCount: value.totalCount ?? 0,
    salespeople: value.salespeople ?? [],
    syncState: value.syncState ?? null,
    recentImportRuns: value.recentImportRuns ?? [],
    canManage: input.canManage,
    hasPermission: true,
  };
}

export async function fetchSalesLeadDetail(
  supabase: SupabaseClient,
  leadId: string,
): Promise<SalesLeadDetail> {
  const { data, error } = await supabase.rpc("get_sales_lead_detail", {
    p_lead_id: leadId,
  });
  if (error) throw error;
  const detail = data as SalesLeadDetail | null;
  if (detail?.lead?.id !== leadId || typeof detail.lead.contacts_visible !== "boolean") {
    throw new Error("sales_lead_read_not_allowed");
  }
  if (
    detail.lead.status === "claimed" &&
    (!detail.lead.contacts_visible || !(Date.parse(detail.lead.expires_at ?? "") > Date.now()))
  ) {
    throw new Error("sales_lead_not_active");
  }
  return detail;
}

export function isLeadAccessError(code: string) {
  return [
    "sales_lead_read_not_allowed",
    "sales_lead_not_found",
    "sales_lead_not_active",
    "sales_lead_contact_not_owned",
    "sales_lead_return_not_owned",
    "sales_lead_assignment_changed",
    "sales_lead_convert_not_allowed",
    "sales_lead_convert_not_owned",
    "sales_lead_converted_locked",
    "sales_lead_review_changed",
    "sales_lead_not_claimed",
    "sales_lead_contact_not_allowed",
    "sales_lead_assign_not_allowed",
    "sales_lead_return_not_allowed",
    "sales_lead_claim_not_allowed",
  ].includes(code);
}

// 只允许业务错误键进入界面翻译，数据库的原始消息留在服务边界。
export function getSalesLeadErrorCode(error: unknown) {
  const message = typeof error === "object" && error && "message" in error ? String(error.message) : "";
  return message.match(/sales_lead_[a-z_]+/)?.[0] ?? "unknown";
}
