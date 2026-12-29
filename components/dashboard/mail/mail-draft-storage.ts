import type { ComposerState } from "./use-mail-workspace";
import type { MailDraftRef } from "@/lib/mail/mail-draft-types";

export type SavedDraft = {
  composer: ComposerState;
  threadId: string | null;
  saved?: MailDraftRef;
  recoveryId?: string;
  attempted?: ComposerState;
  confirmed?: boolean;
};

// 只保留当前编辑器支持的字段，避免旧草稿中隐藏的抄送地址随恢复、修改再次写回。
function editableFields(composer: ComposerState): ComposerState {
  const { mode, to, bcc, subject, body, attachmentIds, attachments } = composer;
  return { mode, to, bcc, subject, body, attachmentIds, attachments };
}

function storageKey(userId: string) {
  // 标签页和登录人双重隔离，避免切换账号时读到别人的邮件内容。
  return `pt5:mail-draft:${userId}`;
}

/** 会话存储只保留可编辑草稿及已上传附件的编号，不保存附件文件内容。 */
export function readMailDraft(userId: string): (SavedDraft & { hadCc: boolean }) | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedDraft>;
    const composer = value.composer;
    if (!composer || !["new", "reply"].includes(composer.mode) ||
      ![composer.to, composer.bcc, composer.subject, composer.body].every((part) => typeof part === "string") ||
      !Array.isArray(composer.attachmentIds) || !Array.isArray(composer.attachments)) return null;
    return {
      composer: editableFields(composer),
      threadId: typeof value.threadId === "string" ? value.threadId : null,
      recoveryId: typeof value.recoveryId === "string" ? value.recoveryId : undefined,
      confirmed: value.confirmed === true,
      ...(value.attempted ? { attempted: editableFields(value.attempted) } : {}),
      ...(value.saved && typeof value.saved.id === "string" &&
          Number.isSafeInteger(value.saved.revision) && typeof value.saved.sendKey === "string"
        ? { saved: value.saved } : {}),
      hadCc: "cc" in composer && typeof composer.cc === "string" && /[^;,\s]/.test(composer.cc),
    };
  } catch {
    return null;
  }
}

export function writeMailDraft(userId: string, value: SavedDraft | null) {
  try {
    if (value) {
      const draft = {
        composer: editableFields(value.composer), threadId: value.threadId, saved: value.saved,
        recoveryId: value.recoveryId, confirmed: value.confirmed,
        attempted: value.attempted ? editableFields(value.attempted) : undefined,
      };
      window.sessionStorage.setItem(storageKey(userId), JSON.stringify(draft));
    } else {
      window.sessionStorage.removeItem(storageKey(userId));
    }
  } catch {
    // 私密浏览模式禁用存储时，当前页面仍保留内存草稿和离开提示。
  }
}
