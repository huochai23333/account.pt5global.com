import type { MailDraftContent, MailDraftRef } from "@/lib/mail/mail-draft-types";

import { clearRecovery, writeRecovery, type RecoveryDraft } from "./mail-draft-recovery";
import { draftErrorKey, draftRef, fetchDraft, persistDraft, sameDraft } from "./mail-draft-requests";
import { writeMailDraft, type SavedDraft } from "./mail-draft-storage";
import { MailWorkspaceRequestError } from "./mail-workspace-request";

export type MailAutoSaveStatus =
  | "idle" | "pending" | "saving" | "saved" | "offline" | "error"
  | "conflict" | "unavailable" | "expired" | "tooLarge";

export function hasDraftContent(value: MailDraftContent) {
  return Boolean(value.to.trim() || value.bcc.trim() || value.subject.trim() ||
    value.body.trim() || value.attachmentIds.length);
}

type Editor = RecoveryDraft & {
  changed: boolean;
  blocked: boolean;
  saving?: Promise<void>;
};

const DELAY = 1200;
const MAX_WAIT = 10_000;

/** 每个编辑器一次只提交一版。异步回执只能更新原稿的版本，不能替换输入框的内容。 */
export class MailDraftAutosave {
  private editor?: Editor;
  private timer?: number;
  private due = 0;
  private retries = 0;
  private active = false;
  private paused = false;

  constructor(
    private readonly viewerId: string,
    private readonly recoveryKey: string | undefined,
    private readonly onStatus: (value: MailAutoSaveStatus) => void,
    private readonly onConfirmed: () => void,
  ) {}

  get saved() { return this.editor?.saved; }

  private stop() {
    window.clearTimeout(this.timer);
    this.due = 0;
  }

  private persistLocal(item: Editor) {
    const { composer, saved, recoveryId, threadId, attempted } = item;
    const state = { composer, saved, recoveryId, threadId, attempted };
    writeMailDraft(this.viewerId, { ...state, confirmed: !item.changed });
    if (item.changed) void writeRecovery(this.viewerId, this.recoveryKey, state);
    else clearRecovery(this.viewerId, recoveryId);
  }

  clear() {
    this.stop();
    if (this.editor) clearRecovery(this.viewerId, this.editor.recoveryId);
    this.editor = undefined;
    this.paused = false;
    this.retries = 0;
    writeMailDraft(this.viewerId, null);
    this.onStatus("idle");
  }

  bind(value: SavedDraft, confirmed = false) {
    this.stop();
    this.editor = {
      composer: value.composer, threadId: value.threadId,
      saved: value.saved ?? { id: crypto.randomUUID(), revision: 0, sendKey: "" },
      recoveryId: value.recoveryId ?? crypto.randomUUID(), attempted: value.attempted,
      changed: !confirmed, blocked: false,
    };
  }

  edit(composer: MailDraftContent, threadId: string | null, expired: boolean) {
    if (this.paused) return;
    if (!this.editor || this.editor.threadId !== threadId) this.bind({ composer, threadId });
    const item = this.editor!;
    item.composer = composer;
    item.changed = true;
    item.blocked = expired || !hasDraftContent(composer);
    this.retries = 0;
    this.persistLocal(item);
    if (item.blocked) {
      this.stop();
      this.onStatus(expired ? "expired" : "idle");
      return;
    }
    this.schedule();
  }

  /** 发送意图未确认期间绝不改写版本，防止改变用于核对任务的发送标识。 */
  pause() {
    this.paused = true;
    this.stop();
    if (this.editor) clearRecovery(this.viewerId, this.editor.recoveryId);
  }

  resume() {
    this.paused = false;
    if (this.editor?.changed && !this.editor.blocked) {
      this.persistLocal(this.editor);
      this.schedule();
    }
  }

  private schedule(retryMs?: number) {
    if (this.paused || !this.active || !this.editor?.changed || this.editor.blocked) return;
    window.clearTimeout(this.timer);
    if (!navigator.onLine) {
      this.onStatus("offline");
      return;
    }
    const now = Date.now();
    if (!retryMs) this.onStatus("pending");
    if (!this.due || retryMs) this.due = now + (retryMs ?? MAX_WAIT);
    this.timer = window.setTimeout(this.background, Math.max(0, Math.min(retryMs ?? DELAY, this.due - now)));
  }

  private background = () => {
    if (!this.paused && this.editor?.changed && !this.editor.blocked && navigator.onLine) {
      void this.flush(false, true).catch(() => { /* 状态提示、退避重试由 flush 统一处理。 */ });
    }
  };

  saveBeforeListing() {
    this.background();
  }

  listen() {
    this.active = true;
    const hide = () => { if (document.visibilityState === "hidden") this.background(); };
    const offline = () => {
      if (!this.paused && this.editor?.changed && !this.editor.blocked) this.onStatus("offline");
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", this.background);
    window.addEventListener("online", this.background);
    window.addEventListener("offline", offline);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", this.background);
      window.removeEventListener("online", this.background);
      window.removeEventListener("offline", offline);
      this.background();
      this.active = false;
      this.stop();
    };
  }

  // 可能已写入但没收到回执。仅当下一版与上次实际提交的快照完全一致时才接续该版本。
  private async reconcile(item: Editor, attempted: MailDraftContent) {
    const { saved, threadId } = item;
    try {
      const remote = await fetchDraft(saved.id);
      if (this.editor !== item) throw new Error("draft_view_changed");
      if (remote.revision === saved.revision) return;
      if (remote.revision !== saved.revision + 1 || remote.threadId !== threadId ||
          remote.sendStatus || !sameDraft(remote.composer, attempted)) {
        throw new MailWorkspaceRequestError("draft_conflict", "draft_conflict");
      }
      item.saved = draftRef(remote);
    } catch (error) {
      if (saved.revision === 0 && error instanceof MailWorkspaceRequestError &&
          error.code === "draft_unavailable") return;
      throw error;
    }
  }

  private async write(item: Editor) {
    this.onStatus("saving");
    const snapshot = item.composer;
    if (item.attempted && !sameDraft(snapshot, item.attempted)) {
      await this.reconcile(item, item.attempted);
    }
    if (this.editor !== item) throw new Error("draft_view_changed");
    item.attempted = snapshot;
    this.persistLocal(item);
    const saved = await persistDraft(item.saved, snapshot, item.threadId, this.viewerId);
    if (this.editor !== item || !this.active) throw new Error("draft_view_changed");
    item.saved = saved;
    item.attempted = undefined;
    item.changed = !sameDraft(item.composer, snapshot);
    this.persistLocal(item);
    this.retries = 0;
    if (!item.changed) {
      this.stop();
      this.onConfirmed();
      this.onStatus("saved");
    }
  }

  async flush(force = false, background = false): Promise<MailDraftRef> {
    const item = this.editor;
    if (!item || this.paused || item.blocked) throw new Error("draft_not_ready");
    if (force && !item.saving) item.changed = true;
    while (item.changed) {
      this.stop();
      if (!item.saving) {
        item.saving = this.write(item).catch(error => {
          if (this.active && this.editor === item) {
            const kind = draftErrorKey(error, "draftSaveFailed");
            if (item.attempted && (
              (kind === "draftAttachmentExpired" && JSON.stringify(item.attempted.attachmentIds) !== JSON.stringify(item.composer.attachmentIds)) ||
              (kind === "draftAutoSave.tooLarge" && !sameDraft(item.attempted, item.composer))
            )) {
              // 旧请求已明确被拒，用户在等待期间已修改附件或缩短正文，后续保存应使用当前版本。
              item.attempted = undefined;
              this.persistLocal(item);
              return;
            }
            if (kind === "draftAutoSave.tooLarge") {
              item.blocked = true;
              item.attempted = undefined;
              this.persistLocal(item);
              this.onStatus("tooLarge");
            } else if (kind === "draftConflict" || kind === "draftUnavailable" || kind === "draftAttachmentExpired") {
              item.blocked = true;
              this.onStatus(kind === "draftConflict" ? "conflict" : kind === "draftUnavailable" ? "unavailable" : "expired");
            } else {
              this.onStatus(navigator.onLine ? "error" : "offline");
              this.schedule(Math.min(30_000, 5000 * 2 ** this.retries++));
            }
          }
          throw error;
        }).finally(() => { item.saving = undefined; });
      }
      await item.saving;
      if (this.editor !== item || !this.active || item.blocked || this.paused) throw new Error("draft_view_changed");
      // 常规输入按防抖节奏保存。手动保存、关闭页面或发送时必须等最新一版。
      if (item.changed && background && this.due && document.visibilityState !== "hidden") break;
    }
    return item.saved;
  }
}
