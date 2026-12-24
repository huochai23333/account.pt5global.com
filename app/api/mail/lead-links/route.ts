import { NextResponse } from "next/server";

import {
  isMailLeadBatchResult,
  MAIL_LEAD_BATCH_LIMIT,
  type MailLeadBatchRequest,
  type MailLeadLinkAction,
  type MailLeadLinkItem,
} from "@/lib/mail/lead-link-types";
import { getMailEnv } from "@/lib/mail/mail-env";
import { requireMailIdentity } from "@/lib/mail/mail-identity";
import { createBlindIndex, decryptMailValue } from "@/lib/mail/mail-security";
import { usableLeadEmail } from "@/lib/sales-lead-email";
import { isWholesaleSalesRole } from "@/lib/sales-staff-roles";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";

import { mailApiError, readAuthenticatedMailJson } from "../_shared";

type EncryptedLink = Omit<MailLeadLinkItem, "subject" | "recipient"> & {
  addressesEnc: string;
  subjectEnc: string;
  emailHash: string;
};

// A receipt refers to one recipient. Never return other To/CC/BCC addresses,
// blind indices, encrypted fields, or any message body in the review queue.
function displayLink(row: EncryptedLink, env: ReturnType<typeof getMailEnv>): MailLeadLinkItem {
  const addresses: unknown = JSON.parse(decryptMailValue(row.addressesEnc, env.contentKey));
  const recipient = Array.isArray(addresses) && addresses.find(
    (address) => typeof address === "string" && createBlindIndex(address, env.emailHashSecret) === row.emailHash,
  );
  if (!recipient) throw new Error("无法核对原始收件人，请联系管理员检查发信记录。");
  return {
    receiptId: row.receiptId,
    revision: row.revision,
    refCode: row.refCode,
    recipientKind: row.recipientKind,
    recipient,
    subject: decryptMailValue(row.subjectEnc, env.contentKey),
    sender: row.sender,
    sentAt: row.sentAt,
    status: row.status,
    isOwn: row.isOwn,
    selectedAssignmentId: row.selectedAssignmentId,
    candidates: row.candidates.map((candidate) => ({
      ...candidate, email: usableLeadEmail(candidate.email),
    })),
  };
}

export async function GET() {
  try {
    const { userId, role } = await requireMailIdentity();
    const { data, error } = await getSupabaseServiceRoleClient().rpc("list_mail_lead_links_v2", { p_actor: userId });
    if (error || !Array.isArray(data)) throw new Error("关联列表暂时无法读取。");
    const env = getMailEnv();
    const items = data
      .filter((row: EncryptedLink) => role === "administrator" ||
        (row.isOwn && row.status !== "ignored" && row.status !== "duplicate"))
      .map((row: EncryptedLink) => displayLink(row, env));
    return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return mailApiError(error, "关联列表暂时无法读取。");
  }
}

function isCounter(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|[1-9]\d{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
}

function isAssignment(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

// 审批只接收申请当时的认领编号，忽略和恢复不允许附带认领。数据库还会在锁内复核每项版本和状态。
function validBatch({ action, items }: MailLeadBatchRequest) {
  if (!["approve", "reject", "ignore", "restore"].includes(action) ||
      !Array.isArray(items) || items.length === 0 || items.length > MAIL_LEAD_BATCH_LIMIT) return false;
  const receipts = new Set<string>();
  return items.every((item) => {
    if (!item || !isCounter(item.receiptId) || item.receiptId === "0" || receipts.has(item.receiptId) ||
        !isCounter(item.revision)) return false;
    receipts.add(item.receiptId);
    return action === "approve" || action === "reject" ? isAssignment(item.assignmentId) : item.assignmentId === null;
  });
}

async function reviewBatch(userId: string, batch: MailLeadBatchRequest) {
  if (!validBatch(batch) || "assignmentId" in batch || "receiptId" in batch || "revision" in batch) {
    return NextResponse.json({ error: "请核对批量操作和收件记录。" }, { status: 400 });
  }
  const { data, error } = await getSupabaseServiceRoleClient().rpc("review_mail_lead_links_batch", {
    p_actor: userId,
    p_action: batch.action,
    p_items: batch.items.map(({ receiptId, revision, assignmentId }) => ({ receiptId, revision, assignmentId })),
  });
  if (error?.code === "42501") return NextResponse.json({ error: "请检查当前权限。" }, { status: 403 });
  if (error || !isMailLeadBatchResult(data, batch.items.length)) {
    throw new Error("批量操作结果暂时无法确认，请刷新后核对。");
  }
  return NextResponse.json({ ok: true, applied: data.applied, skipped: data.skipped });
}

export async function POST(request: Request) {
  try {
    const { identity, body } = await readAuthenticatedMailJson<MailLeadBatchRequest | {
      receiptId: string; revision: string; assignmentId: string; action: MailLeadLinkAction;
    }>(request, 16 * 1024);
    if (body && typeof body === "object" && "items" in body) {
      if (identity.role !== "administrator") {
        return NextResponse.json({ error: "只有管理员可以批量处理关联。" }, { status: 403 });
      }
      return await reviewBatch(identity.userId, body);
    }
    if (!body || !isCounter(body.receiptId) || body.receiptId === "0" || !isCounter(body.revision) ||
        !isAssignment(body.assignmentId) ||
        !["submit", "approve", "reject"].includes(body.action)) {
      return NextResponse.json({ error: "请核对收件记录和线索。" }, { status: 400 });
    }
    // 业务组长与业务员仅能提交自己的关联申请，审批仍限管理员。
    const allowed = body.action === "submit"
      ? isWholesaleSalesRole(identity.role)
      : identity.role === "administrator";
    if (!allowed) {
      return NextResponse.json({ error: "当前账号不能执行此操作。" }, { status: 403 });
    }
    const { data, error } = await getSupabaseServiceRoleClient().rpc("review_mail_lead_link", {
      p_actor: identity.userId, p_recipient: body.receiptId, p_revision: body.revision,
      p_assignment: body.assignmentId, p_action: body.action,
    });
    if (error?.code === "42501") return NextResponse.json({ error: "请检查当前权限。" }, { status: 403 });
    if (error?.message === "mail_link_stale") {
      return NextResponse.json({ error: "关联状态或归属已变化，请刷新后核对。", code: "mail_link_stale" }, { status: 409 });
    }
    if (error || data?.ok !== true) throw new Error("关联结果暂时无法确认，请刷新后核对。");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mailApiError(error, "关联结果暂时无法确认，请刷新后核对。");
  }
}
