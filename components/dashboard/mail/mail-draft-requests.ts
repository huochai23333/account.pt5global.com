import type {
  MailDraftContent,
  MailDraftDetail,
  MailDraftRef,
  MailDraftSummary,
} from "@/lib/mail/mail-draft-types";
import { MailWorkspaceRequestError, requestMailJson } from "./mail-workspace-request";

const endpoint = "/api/mail/drafts";

export function draftErrorKey(error: unknown, fallback: "draftOpenFailed" | "draftSaveFailed" | "draftDeleteFailed") {
  if (error instanceof MailWorkspaceRequestError) {
    if (error.code === "draft_conflict") return "draftConflict";
    if (error.code === "draft_unavailable") return "draftUnavailable";
    if (error.code === "draft_attachment_unavailable") return "draftAttachmentExpired";
  }
  return fallback;
}

export function draftRef({ id, revision, sendKey }: MailDraftRef): MailDraftRef {
  return { id, revision, sendKey };
}

export async function fetchDraft(id: string) {
  const { draft } = await requestMailJson<{ draft: MailDraftDetail }>(
    `${endpoint}?id=${encodeURIComponent(id)}`,
    { cache: "no-store", signal: AbortSignal.timeout(20_000) },
  );
  if (draft?.id !== id || !draft.sendKey || !draft.composer ||
      (draft.composer.mode === "reply") !== Boolean(draft.threadId)) {
    throw new Error("invalid_draft_receipt");
  }
  return draft;
}

export async function persistDraft(ref: MailDraftRef, composer: MailDraftContent, threadId: string | null) {
  const { draft } = await requestMailJson<{ draft: MailDraftDetail }>(endpoint, {
    method: "POST",
    body: JSON.stringify({ id: ref.id, revision: ref.revision, composer, threadId }),
    signal: AbortSignal.timeout(25_000),
  });
  // 只有同一条记录的完整保存回执才允许清空编辑器或继续入队。
  if (draft?.id !== ref.id || draft.revision !== ref.revision + 1 || !draft.sendKey ||
      draft.threadId !== threadId || !draft.composer ||
      (["mode", "to", "bcc", "subject", "body"] as const).some(key => draft.composer[key] !== composer[key]) ||
      JSON.stringify(draft.composer.attachmentIds) !== JSON.stringify(composer.attachmentIds)) {
    throw new Error("invalid_draft_receipt");
  }
  return draftRef(draft);
}

export async function discardDraft({ id, revision }: MailDraftSummary) {
  const receipt = await requestMailJson<{ deletedId: string }>(endpoint, {
    method: "DELETE", body: JSON.stringify({ id, revision }), signal: AbortSignal.timeout(20_000),
  });
  if (receipt.deletedId !== id) throw new Error("invalid_delete_receipt");
}
