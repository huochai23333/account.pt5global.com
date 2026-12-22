import type { SupabaseClient } from "@supabase/supabase-js";
import { getTeamReviewQueue } from "./admin-reviews";
import { getCurrentUser } from "./current-session-auth";
import { withRequestTimeout } from "./request-timeout";
import { changeTeam } from "./wholesale-team-client";
import type { TeamRequest } from "./wholesale-teams";

export const adminReviewUnconfirmed = "admin_review_unconfirmed";

type ReviewTarget = { id: string; userId: string };
type ReviewAction = "approve" | "reject";
type ReviewExpectation = ReviewTarget & { reviewerId: string; status: "pass" | "denied" };
type ReviewResponse = { data: unknown; error: { message: string } | null; status: number };
type ReviewReadback = { data: unknown; error: unknown };

export async function reviewTeamRequest(
  supabase: SupabaseClient,
  input: { row: TeamRequest; reviewerId: string; approve: boolean; reason: string; requestId: string },
) {
  const { row, reviewerId, approve, requestId } = input;
  const reason = input.reason.trim();
  const actor = await getCurrentUser(supabase);
  if (actor?.id !== reviewerId || row.status !== "pending") throw new Error(adminReviewUnconfirmed);

  // 即使网络断开，审批也可能已提交。只独立读取同一份申请，不自动重试写入。
  let failure: unknown;
  const result = await changeTeam({
    action: "review", id: row.id, approve, reason, request_id: requestId,
  }).catch((error: unknown) => {
    failure = error;
    return null;
  });
  const queue = await getTeamReviewQueue(supabase, reviewerId);
  const saved = queue?.requests.find((entry) => entry.id === row.id);
  const status = approve ? "approved" : "rejected";
  // 只有写入结果不明时允许读回补证；明确的权限或并发冲突不能解释为本次审批成功。
  const matchesReceipt = result
    ? result.id === row.id && result.status === status
    : failure instanceof Error && failure.message === "team_unconfirmed";
  const confirmed = Boolean(
    matchesReceipt &&
    saved && saved.member_id === row.member_id && saved.requested_by === row.requested_by &&
    saved.kind === row.kind && saved.from_team_id === row.from_team_id && saved.to_team_id === row.to_team_id &&
    saved.status === status && saved.reviewed_by === reviewerId &&
    saved.review_note === reason && saved.reviewed_at && Number.isFinite(Date.parse(saved.reviewed_at)),
  );
  return { queue, confirmed, failure };
}

export async function reviewMediaAsset(supabase: SupabaseClient, target: ReviewTarget, action: ReviewAction) {
  const expected = await getReviewExpectation(supabase, target, action);
  const input = { _asset_id: target.id };
  return confirmReviewResult(
    expected,
    "reviewed_at",
    // verified-rpc: 共用确认函数检查返回记录，再独立核对已保存终态。
    action === "approve" ? supabase.rpc("approve_user_media_asset", input) : supabase.rpc("deny_user_media_asset", input),
    supabase.from("user_media_assets")
      .select("id,user_id,status,reviewer_user_id,reviewed_at")
      .eq("id", target.id)
      .maybeSingle(),
  );
}

export async function reviewPrivacyRequest(supabase: SupabaseClient, target: ReviewTarget, action: ReviewAction) {
  const expected = await getReviewExpectation(supabase, target, action);
  const input = { _request_id: target.id };
  return confirmReviewResult(
    expected,
    "review_at",
    // verified-rpc: 共用确认函数核对编号、状态、审核人和审核时间。
    action === "approve" ? supabase.rpc("approve_user_privacy_request", input) : supabase.rpc("deny_user_privacy_request", input),
    supabase.from("user_privacy_requests")
      .select("id,user_id,status,reviewer_user_id,review_at")
      .eq("id", target.id)
      .maybeSingle(),
  );
}

async function getReviewExpectation(supabase: SupabaseClient, target: ReviewTarget, action: ReviewAction): Promise<ReviewExpectation> {
  const actor = await getCurrentUser(supabase);
  if (!actor) throw new Error(adminReviewUnconfirmed);
  return { ...target, reviewerId: actor.id, status: action === "approve" ? "pass" : "denied" };
}

async function confirmReviewResult(
  expected: ReviewExpectation,
  timeField: "reviewed_at" | "review_at",
  request: PromiseLike<ReviewResponse>,
  readback: PromiseLike<ReviewReadback>,
) {
  const result = await withRequestTimeout(request).catch(() => null);
  // 数据库明确拒绝时停止。连接中断时，原事务仍可能已完成，只做独立读回。
  if (result?.error && result.status >= 400 && result.status < 500) throw result.error;
  const returnedTime = result && !result.error
    ? readReviewTime(result.data, expected, timeField)
    : null;
  if (result && !result.error && returnedTime === null) throw new Error(adminReviewUnconfirmed);

  const saved = await withRequestTimeout(readback).catch(() => null);
  const savedTime = saved && !saved.error ? readReviewTime(saved.data, expected, timeField) : null;
  if (savedTime === null || (returnedTime !== null && savedTime !== returnedTime)) {
    throw new Error(adminReviewUnconfirmed);
  }
}

function readReviewTime(value: unknown, expected: ReviewExpectation, timeField: "reviewed_at" | "review_at") {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const time = row[timeField];
  if (
    row.id !== expected.id || row.user_id !== expected.userId ||
    row.status !== expected.status || row.reviewer_user_id !== expected.reviewerId ||
    typeof time !== "string"
  ) return null;
  const parsedTime = Date.parse(time);
  return Number.isFinite(parsedTime) ? parsedTime : null;
}
