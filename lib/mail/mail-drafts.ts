import "server-only";

import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";

import { outboundAttachmentStatus } from "./mail-attachment-policy";
import type { MailDraftContent, MailDraftDetail, MailDraftSummary } from "./mail-draft-types";
import { getMailEnv } from "./mail-env";
import { decryptMailValue, encryptMailValue } from "./mail-security";
import { assertThreadAccess, databaseError, MailThreadUnavailableError } from "./mail-thread-access";
import type { MailIdentity } from "./mail-types";

const PAGE_SIZE = 20;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
type DraftRow = {
  id: string;
  revision: number;
  send_key: string;
  thread_id: string | null;
  content_enc: string;
  updated_at: string;
};

const draftErrors = {
  draft_invalid: "草稿内容不完整，请检查后再试。",
  draft_unavailable: "这封草稿已不存在或你已无法访问该会话。",
  draft_conflict: "这封草稿已更新或正在发送，请重新打开后再操作。",
  draft_attachment_unavailable: "部分附件已过期或不可用，请移除后重新上传。",
};

export class MailDraftError extends Error {
  constructor(readonly code: keyof typeof draftErrors) {
    super(draftErrors[code]);
  }
}

function uuid(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new MailDraftError("draft_invalid");
  return value.toLowerCase();
}

function revision(value: unknown, allowNew: boolean) {
  if (typeof value !== "number" || !Number.isInteger(value) ||
      value < (allowNew ? 0 : 1) || value > 2147483647) {
    throw new MailDraftError("draft_invalid");
  }
  return value;
}

// 草稿允许只填写一部分内容，不套用正式发件的完整性校验。只摘取编辑器的白名单字段。
function editableContent(input: unknown, threadId: string | null): MailDraftContent {
  const { mode, to, bcc, subject, body, attachmentIds, attachments } =
    (input ?? {}) as Partial<MailDraftContent>;
  if (mode !== (threadId ? "reply" : "new") ||
    typeof to !== "string" || typeof bcc !== "string" ||
    typeof subject !== "string" || typeof body !== "string" ||
    !Array.isArray(attachmentIds) || !Array.isArray(attachments) ||
    attachmentIds.length > 10 || attachments.length !== attachmentIds.length ||
    (!attachmentIds.length && ![to, bcc, subject, body].some((field) => field.trim()))) {
    throw new MailDraftError("draft_invalid");
  }
  const ids = attachmentIds.map(uuid);
  if (new Set(ids).size !== ids.length) throw new MailDraftError("draft_invalid");
  const files = attachments.map((file, index) => {
    if (!file || uuid(file.id) !== ids[index] || typeof file.name !== "string") {
      throw new MailDraftError("draft_invalid");
    }
    return { id: ids[index], name: file.name };
  });
  return { mode, to, bcc, subject, body, attachmentIds: ids, attachments: files };
}

function decode(row: DraftRow) {
  return editableContent(JSON.parse(decryptMailValue(row.content_enc, getMailEnv().contentKey)), row.thread_id);
}

/** 先按身份过滤，再分页和统计。左连接保留没有会话的新邮件，不返回失权回复的任何摘要。 */
function visibleDrafts(identity: MailIdentity) {
  let query = getSupabaseServiceRoleClient().from("mail_drafts")
    .select("id,revision,send_key,thread_id,content_enc,updated_at,visible:mail_threads(id)", { count: "exact" })
    .eq("owner_id", identity.userId)
    .eq("visible.intake_status", "active")
    .is("visible.deleted_at", null)
    .or("thread_id.is.null,visible.not.is.null");
  if (identity.role !== "administrator") query = query.eq("visible.assigned_user_id", identity.userId);
  return query;
}

async function findDraft(identity: MailIdentity, id: string) {
  const { data, error } = await visibleDrafts(identity).eq("id", id).maybeSingle<DraftRow>();
  if (error) databaseError("草稿暂时无法读取。", error);
  return data;
}

async function sendStatuses(identity: MailIdentity, rows: DraftRow[]) {
  const statuses = new Map<string, string>();
  if (!rows.length) return statuses;
  const { data, error } = await getSupabaseServiceRoleClient().from("mail_outbound_jobs")
    .select("idempotency_key,status")
    .eq("actor_user_id", identity.userId)
    .in("idempotency_key", rows.map((row) => "draft:" + row.send_key));
  if (error) databaseError("草稿发送状态暂时无法确认。", error);
  for (const job of data ?? []) statuses.set(job.idempotency_key, job.status);
  return statuses;
}

function summarize(row: DraftRow, content: MailDraftContent, statuses: Map<string, string>): MailDraftSummary {
  return {
    id: row.id,
    revision: row.revision,
    sendKey: row.send_key,
    threadId: row.thread_id,
    updatedAt: row.updated_at,
    to: content.to,
    subject: content.subject,
    preview: content.body.trim().replace(/\s+/g, " ").slice(0, 120),
    attachmentCount: content.attachmentIds.length,
    sendStatus: statuses.get("draft:" + row.send_key) ?? null,
  };
}

export async function listMailDrafts(identity: MailIdentity, page: number) {
  if (!Number.isSafeInteger(page) || page < 1 || page > Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE)) {
    throw new MailDraftError("draft_invalid");
  }
  const { data, count, error, status } = await visibleDrafts(identity)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    .returns<DraftRow[]>();
  // 最后一页被删除或转交后，PostgREST 对越界偏移返回 416，不附可用的分页总数。
  if (page > 1 && status === 416) {
    const latest = await visibleDrafts(identity).limit(1);
    if (latest.error || latest.count === null) databaseError("草稿数量暂时无法读取。", latest.error);
    return { drafts: [], totalCount: latest.count };
  }
  if (error || !data || count === null) databaseError("草稿箱暂时无法读取。", error);
  const statuses = await sendStatuses(identity, data);
  return { drafts: data.map((row) => summarize(row, decode(row), statuses)), totalCount: count };
}

// 附件是本人上传的短期引用。打开旧稿时保留失效项，不能仅删除编号后让用户误以为已附上。
async function unavailableAttachments(identity: MailIdentity, content: MailDraftContent) {
  if (!content.attachmentIds.length) return [];
  const { data, error } = await getSupabaseServiceRoleClient().from("mail_uploads")
    .select("id,filename_enc,scan_status,scan_error,consumed_at,expires_at")
    .eq("user_id", identity.userId)
    .in("id", content.attachmentIds);
  if (error) databaseError("草稿附件暂时无法核对。", error);
  const available = new Map<string, string>();
  for (const row of data ?? []) {
    if (!row.consumed_at && Date.parse(row.expires_at) > Date.now() && outboundAttachmentStatus(row)) {
      available.set(row.id, decryptMailValue(row.filename_enc, getMailEnv().contentKey));
    }
  }
  return content.attachments.filter((file) => available.get(file.id) !== file.name).map((file) => file.id);
}

export async function getMailDraft(identity: MailIdentity, id: string): Promise<MailDraftDetail> {
  const row = await findDraft(identity, uuid(id));
  if (!row) throw new MailDraftError("draft_unavailable");
  const composer = decode(row);
  const [statuses, unavailableAttachmentIds] = await Promise.all([
    sendStatuses(identity, [row]),
    unavailableAttachments(identity, composer),
  ]);
  return { ...summarize(row, composer, statuses), composer, unavailableAttachmentIds };
}

function writeError(error: { code: string; message: string }): never {
  if (error.message === "mail_draft_in_flight") throw new MailDraftError("draft_conflict");
  if (error.message === "mail_draft_unavailable" || error.code === "23503") {
    throw new MailDraftError("draft_unavailable");
  }
  databaseError("草稿操作暂时无法确认，请重新加载后核对。", error);
}

export async function saveMailDraft(identity: MailIdentity, input: unknown) {
  const value = (input ?? {}) as Record<string, unknown>;
  // 同一浏览器的另一页可能已切换账号。旧标签页不能把自动保存的内容写入新账号。
  if (value.viewerId !== undefined && value.viewerId !== identity.userId) throw new MailDraftError("draft_unavailable");
  const id = uuid(value.id);
  const expected = revision(value.revision, true);
  const threadId = value.threadId === null ? null : uuid(value.threadId);
  const composer = editableContent(value.composer, threadId);
  if (threadId) {
    try {
      await assertThreadAccess(identity, threadId);
    } catch (error) {
      if (error instanceof MailThreadUnavailableError) throw new MailDraftError("draft_unavailable");
      throw error;
    }
  }
  if ((await unavailableAttachments(identity, composer)).length) {
    throw new MailDraftError("draft_attachment_unavailable");
  }
  const serialized = JSON.stringify(composer);
  const content_enc = encryptMailValue(serialized, getMailEnv().contentKey);
  const drafts = getSupabaseServiceRoleClient().from("mail_drafts");
  if (expected === 0) {
    const { error } = await drafts.insert({ id, owner_id: identity.userId, thread_id: threadId, content_enc });
    if (error && error.code !== "23505") writeError(error);
  } else {
    // 不能用修改请求给原回复换会话，或将失去访问权限的回复转为普通新邮件。
    let query = drafts.update({ content_enc })
      .eq("owner_id", identity.userId).eq("id", id).eq("revision", expected);
    query = threadId ? query.eq("thread_id", threadId) : query.is("thread_id", null);
    const { error } = await query;
    if (error) writeError(error);
  }
  // 每次都独立读回本人可见的持久化结果。丢回执后重试仅接受下一版且全部字段相同的记录。
  const saved = await getMailDraft(identity, id);
  if (saved.revision !== expected + 1 || saved.threadId !== threadId ||
      JSON.stringify(saved.composer) !== serialized) {
    throw new MailDraftError("draft_conflict");
  }
  return saved;
}

export async function deleteMailDraft(identity: MailIdentity, input: unknown) {
  const value = (input ?? {}) as Record<string, unknown>;
  const id = uuid(value.id);
  const expected = revision(value.revision, false);
  const row = await findDraft(identity, id);
  if (!row) throw new MailDraftError("draft_unavailable");
  if (row.revision !== expected) throw new MailDraftError("draft_conflict");
  const { data, error } = await getSupabaseServiceRoleClient().from("mail_drafts")
    .delete().eq("owner_id", identity.userId).eq("id", id).eq("revision", expected)
    .select("id").maybeSingle();
  if (error) writeError(error);
  if (data?.id !== id) throw new MailDraftError("draft_conflict");
  return { deletedId: id };
}
