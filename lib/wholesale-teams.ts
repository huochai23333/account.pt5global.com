import type { SalesLead } from "./sales-leads-types";
import type { WholesaleCommission, WholesaleCustomer, WholesaleOrder } from "./wholesale-types";

export type Team = {
  id: string;
  name: string;
  description: string;
  leader_id: string;
  created_at: string;
  updated_at: string;
};

// 名称是业务数据，中英文界面都与数据库使用同一后缀。仅用于预览和核对写后回读。
export function teamNameForLeader(leader: Pick<TeamPerson, "name" | "user_id">) {
  return `${leader.name.trim() || leader.user_id.slice(0, 8)}团队`;
}

export type TeamStats = {
  leads: number;
  late: number;
  overdue: number;
  expiring: number;
  customers: number;
  orders: number;
  waiting_orders: number;
  small_orders: number;
  sales_rmb: number;
  profit_rmb: number;
  commission_rmb: number;
  pending_rmb: number;
  unsettled: number;
};

export type TeamPerson = {
  user_id: string;
  name: string;
  email: string | null;
  status: string;
  role: "salesman" | "manager";
  team_id: string | null;
  joined_at: string | null;
  // 组长只能查看当前组员的业绩，其他候选人只带识别信息。
  stats: TeamStats | null;
};

export type TeamRequest = {
  id: string;
  kind: "add" | "remove" | "transfer";
  status: "pending" | "approved" | "rejected" | "invalidated";
  member_id: string;
  member_name: string;
  member_email?: string | null;
  from_team_id: string | null;
  from_team_name: string | null;
  to_team_id: string | null;
  to_team_name: string | null;
  requested_by: string;
  requester_name: string;
  reason: string | null;
  created_at: string;
  reviewed_by: string | null;
  reviewer_name?: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export type TeamEvent = {
  id: string;
  team_id: string;
  actor_id: string;
  actor_name: string | null;
  member_id: string | null;
  member_name: string | null;
  kind: string;
  request_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export type TeamBoard = {
  viewer_id: string;
  is_admin: boolean;
  teams: Team[];
  destinations: Pick<Team, "id" | "name">[];
  people: TeamPerson[];
  requests: TeamRequest[];
  events: TeamEvent[];
  unassigned_orders: number;
};

export type TeamMemberData = {
  as_of: string;
  leads: (SalesLead & { manual_reply: boolean; last_outcome: string | null })[];
  customers: WholesaleCustomer[];
  orders: (WholesaleOrder & { customer_name: string | null })[];
  commissions: (WholesaleCommission & {
    order_number: string;
    order_month: string;
    ordered_at: string;
    customer_name: string | null;
  })[];
};

export type TeamAction = { request_id: string } & (
  | { action: "create"; description?: string; leader_id: string }
  | { action: "edit"; team_id: string; description: string; version: string }
  | { action: "dissolve"; team_id: string; leader_id: string; version: string }
  | {
      action: "handover";
      team_id: string;
      leader_id: string;
      successor_id: string;
      successor_team_id: string | null;
      suspend: boolean;
      version: string;
    }
  | {
      action: "move";
      member_id: string;
      from_team_id: string | null;
      to_team_id: string | null;
      reason: string;
    }
  | { action: "review"; id: string; approve: boolean; reason: string }
);

export type TeamResult = {
  team_id?: string | null;
  id?: string | null;
  status?: TeamRequest["status"];
  sync_pending?: boolean;
};

export const teamErrors = [
  "team_forbidden",
  "team_conflict",
  "team_invalid",
  "team_leader_required",
  "team_name_fixed",
  "team_not_found",
  "team_handover_required",
  "team_unavailable",
  "team_unconfirmed",
] as const;

export function isTeamError(message: unknown): message is (typeof teamErrors)[number] {
  return teamErrors.some((code) => code === message);
}
