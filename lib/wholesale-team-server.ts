import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { syncPendingTargetAuthMetadata } from "./admin-people-auth-metadata";
import { withRequestTimeout } from "./request-timeout";
import type { TeamAction, TeamBoard, TeamResult } from "./wholesale-teams";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function isId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function isDate(value: string | null) {
  if (value === null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function isTeamAction(value: unknown): value is TeamAction {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  if ("name" in row || !isId(row.request_id)) return false;
  switch (row.action) {
    case "create":
      return (
        isId(row.leader_id) &&
        (row.description === undefined || typeof row.description === "string") &&
        Object.keys(row).every((key) => ["action", "request_id", "leader_id", "description"].includes(key))
      );
    case "edit":
      return (
        isId(row.team_id) &&
        typeof row.version === "string" &&
        typeof row.description === "string" &&
        Object.keys(row).every((key) => ["action", "request_id", "team_id", "version", "description"].includes(key))
      );
    case "dissolve":
      return isId(row.team_id) && isId(row.leader_id) && typeof row.version === "string";
    case "handover":
      return (
        isId(row.team_id) &&
        isId(row.leader_id) &&
        isId(row.successor_id) &&
        (row.successor_team_id === null || isId(row.successor_team_id)) &&
        typeof row.suspend === "boolean" &&
        typeof row.version === "string"
      );
    case "move":
      // 两侧必须显式填写。漏传目的地不能被解释成退组。
      return (
        isId(row.member_id) &&
        (row.from_team_id === null || isId(row.from_team_id)) &&
        (row.to_team_id === null || isId(row.to_team_id)) &&
        row.from_team_id !== row.to_team_id &&
        typeof row.reason === "string"
      );
    case "review":
      return isId(row.id) && typeof row.approve === "boolean" && typeof row.reason === "string";
    default:
      return false;
  }
}

async function readTeamData(supabase: SupabaseClient, rpc: string, args: Record<string, string | null>) {
  // 只用当前会话调用数据库。每个读取入口独立核对在职状态、所带团队与最新归属。
  const { data, error } = await withRequestTimeout(supabase.rpc(rpc, args));
  if (error || !data) throw new Error(error?.message ?? "team_unavailable");
  return data;
}

export async function getTeamBoard(
  supabase: SupabaseClient,
  start: string | null = null,
  end: string | null = null,
): Promise<TeamBoard> {
  const board = await readTeamData(supabase, "get_wholesale_team_board", { p_start: start, p_end: end });
  return { ...board, unassigned_orders: board.unassigned_orders ?? 0 };
}

export function getTeamView(supabase: SupabaseClient, query: URLSearchParams) {
  const member = query.get("member");
  const lead = query.get("lead");
  const start = query.get("start");
  const end = query.get("end");
  if (
    !isDate(start) ||
    !isDate(end) ||
    (start && end && start > end) ||
    (member !== null && !isId(member)) ||
    (lead !== null && (!member || !isId(lead)))
  ) {
    throw new Error("team_invalid");
  }
  if (!member) return getTeamBoard(supabase, start, end);
  if (lead) return readTeamData(supabase, "get_wholesale_team_lead", { p_user_id: member, p_lead_id: lead });
  return readTeamData(supabase, "get_wholesale_team_member", {
    p_user_id: member,
    p_start: start,
    p_end: end,
  });
}

export async function saveTeamChange(supabase: SupabaseClient, input: TeamAction): Promise<TeamResult> {
  const { data, error } = await withRequestTimeout(supabase.rpc("change_wholesale_team", { p_input: input }));
  if (error) throw new Error(error.message);
  if (
    !data ||
    data.request_id !== input.request_id ||
    data.action !== input.action ||
    !Array.isArray(data.sync_user_ids)
  ) {
    throw new Error("team_unconfirmed");
  }
  if (input.action === "move") {
    const kind = !input.from_team_id ? "add" : !input.to_team_id ? "remove" : "transfer";
    if (data.member_id !== input.member_id || data.kind !== kind) throw new Error("team_unconfirmed");
  }
  if (input.action === "create" && (!isId(data.team_id) || data.leader_id !== input.leader_id)) {
    throw new Error("team_unconfirmed");
  }
  if (
    (input.action === "edit" || input.action === "handover" || input.action === "dissolve") &&
    data.team_id !== input.team_id
  ) {
    throw new Error("team_unconfirmed");
  }
  // 仅使用事务回执中的人员做 Auth 补偿。业务权限立即以数据库为准，失败可从账号管理重试。
  const synced = await Promise.all(data.sync_user_ids.map(syncPendingTargetAuthMetadata));
  return { ...data, sync_user_ids: undefined, sync_pending: synced.includes(false) };
}
