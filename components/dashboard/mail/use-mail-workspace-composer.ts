"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useTranslations } from "next-intl";

import type { MailThreadDetail, MailThreadQuery, OutboundMessageInput } from "@/lib/mail/mail-types";
import type { MailDraftContent, MailDraftSummary } from "@/lib/mail/mail-draft-types";

import { draftErrorKey, draftRef, fetchDraft } from "./mail-draft-requests";
import { readMailDraft, writeMailDraft, type SavedDraft } from "./mail-draft-storage";
import { readRecovery, clearRecovery } from "./mail-draft-recovery";
import { MailDraftAutosave, hasDraftContent, type MailAutoSaveStatus } from "./mail-draft-autosave";
import { readMailSendIntent, writeMailSendIntent, type MailSendIntent } from "./mail-send-intent";
import { runMailSendFlow } from "./mail-send-flow";
import { requestMailJson } from "./mail-workspace-request";
import type { useMailDraftGuard } from "./use-mail-draft-guard";

export type ComposerState = MailDraftContent;

export const EMPTY_COMPOSER: ComposerState = { mode: "new", to: "", bcc: "", subject: "", body: "", attachmentIds: [], attachments: [] };
type SetValue<T> = Dispatch<SetStateAction<T>>;

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("附件内容无法读取。"));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      resolve(value.includes(",") ? value.slice(value.indexOf(",") + 1) : value);
    };
    reader.readAsDataURL(file);
  });
}

/** 草稿、附件和发送标识共用一份撰写状态，失败时才能安全恢复原任务。 */
export function useMailWorkspaceComposer(input: {
  viewerId: string;
  recoveryKey?: string;
  signatureVersion?: number;
  selected: MailThreadDetail | null;
  setSelected: SetValue<MailThreadDetail | null>;
  filters: MailThreadQuery;
  loadThreads: (filters: MailThreadQuery, options?: { skipDraftGuard?: boolean }) => Promise<void>;
  draftGuard: ReturnType<typeof useMailDraftGuard>;
  restoreThread: (threadId: string) => Promise<"restored" | "failed" | "unavailable" | void>;
  getViewVersion: () => number;
  onStartNew: () => void;
  setBusy: SetValue<string | null>;
  setFeedback: SetValue<string | null>;
  setAiDraft: SetValue<string>;
  onUnavailable: () => void;
}) {
  const { draftGuard, filters, loadThreads, restoreThread, getViewVersion, onStartNew, onUnavailable, selected, setAiDraft, setBusy, setFeedback, setSelected, viewerId } = input;
  const { setDirty, lockedRef } = draftGuard;
  const t = useTranslations("MailWorkspace");
  const [composer, setComposer] = useState<ComposerState>(EMPTY_COMPOSER);
  const [pendingSend, setPendingSend] = useState(false);
  const pendingIntentRef = useRef<MailSendIntent | null>(null);
  const sending = useRef(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<MailAutoSaveStatus>("idle");
  const { recoveryKey } = input;
  const [autosave] = useState(() => new MailDraftAutosave(
    viewerId, recoveryKey, setAutoSaveStatus, () => { setDirty(false); setRetryFailed(false); },
  ));
  useEffect(() => autosave.listen(), [autosave]);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const unavailableAttachmentIds = unavailable.filter(id => composer.attachmentIds.includes(id));
  const draftThreadIdRef = useRef<string | null>(null);
  const restoringId = useRef<string | undefined>(undefined);
  const draftEditVersion = useRef(0);
  const getDraftEditVersion = useCallback(() => draftEditVersion.current, []);
  const [draftReady, setDraftReady] = useState(false);
  const clearReply = useCallback(() => {
    // 回复草稿含会话主题和客户地址。失去查看权限后，也清除同一封的页面备份。
    draftEditVersion.current += 1;
    draftThreadIdRef.current = null;
    // 等待原会话权限时，用户也可以确认放弃草稿。此时编辑器尚未绑定恢复副本。
    if (restoringId.current) clearRecovery(viewerId, restoringId.current);
    restoringId.current = undefined;
    autosave.clear();
    setRetryFailed(false);
    setUnavailable([]);
    setComposer(EMPTY_COMPOSER);
    setAiDraft("");
    setDirty(false);
  }, [setAiDraft, setDirty, autosave, viewerId]);

  useEffect(() => {
    const session = readMailDraft(viewerId);
    const intent = readMailSendIntent(viewerId);
    // 在草稿去掉旧地址前把标记绑定到原发送标识，刷新后仍须先核对该任务。
    if (intent?.jobId === null && session?.hadCc) {
      intent.legacyCcRemoved = true;
      writeMailSendIntent(viewerId, intent);
    }
    pendingIntentRef.current = intent;
    lockedRef.current = Boolean(intent);
    setPendingSend(Boolean(intent));
    let active = true;
    const editVersion = draftEditVersion.current;
    let viewVersion = getViewVersion();
    const current = () => active && editVersion === draftEditVersion.current && viewVersion === getViewVersion();
    async function restore() {
      // 刷新优先使用同一标签页的输入。关页重开只恢复本账号未同步的加密副本。
      const saved: SavedDraft | null = session ?? (intent ? null : await readRecovery(viewerId, recoveryKey));
      if (!current()) return;
      if (!saved) { setDraftReady(true); return; }
      restoringId.current = saved.recoveryId;
      setDirty(!saved.confirmed);
      if (saved.confirmed && saved.saved && !intent) {
        try {
          const latest = await fetchDraft(saved.saved.id);
          if (!current()) return;
          if (latest.sendStatus && latest.sendStatus !== "failed") {
            clearReply();
            setFeedback(t("draftPendingSend"));
            setDraftReady(true);
            return;
          }
          saved.composer = latest.composer;
          saved.threadId = latest.threadId;
          saved.saved = draftRef(latest);
          setUnavailable(latest.unavailableAttachmentIds);
          setRetryFailed(latest.sendStatus === "failed");
        } catch (error) {
          if (!current()) return;
          const key = draftErrorKey(error, "draftOpenFailed");
          if (key === "draftUnavailable") clearReply();
          setFeedback(t(key));
          setDraftReady(true);
          return;
        }
      }
      // 恢复回复前重新校验会话，不向旧负责人短暂展示收件地址和正文。
      const context = saved.composer.mode === "reply"
        ? (saved.threadId ? restoreThread(saved.threadId) : Promise.resolve("unavailable"))
        : Promise.resolve("restored");
      viewVersion = getViewVersion();
      const result = await context;
      if (!current()) return;
      if (result === "unavailable") {
        clearReply();
        onUnavailable();
      } else if (result === "restored") {
        restoringId.current = undefined;
        draftThreadIdRef.current = saved.threadId;
        autosave.bind(saved, Boolean(saved.confirmed));
        if (intent) autosave.pause();
        setComposer(saved.composer);
        if (saved.confirmed) setAutoSaveStatus("saved");
      } else return;
      setDraftReady(true);
    }
    void restore();
    return () => { active = false; };
  }, [viewerId, recoveryKey, setDirty, restoreThread, clearReply, onUnavailable, getViewVersion,
    lockedRef, autosave, setFeedback, t]);

  useEffect(() => {
    if (!draftReady) return;
    const threadId = composer.mode === "reply" ? selected?.id ?? draftThreadIdRef.current : null;
    if (pendingSend) writeMailDraft(viewerId, { composer, threadId, saved: autosave.saved });
    else if (draftGuard.dirty && (threadId || composer.mode === "new")) {
      autosave.edit(composer, threadId, unavailableAttachmentIds.length > 0);
    }
  }, [autosave, composer, draftGuard.dirty, draftReady, pendingSend, viewerId, selected?.id, unavailableAttachmentIds.length]);

  const saveSendIntent = useCallback((intent: MailSendIntent | null) => {
    pendingIntentRef.current = intent;
    writeMailSendIntent(viewerId, intent);
    setPendingSend(Boolean(intent));
  }, [viewerId]);

  const resetEditor = useCallback(() => {
    onStartNew();
    clearReply();
    setDraftReady(true);
    setSelected(null);
  }, [clearReply, onStartNew, setSelected]);

  const openDraft = async (item: MailDraftSummary) => {
    if (!await draftGuard.canDiscard() || lockedRef.current) return false;
    lockedRef.current = true;
    setBusy("draft-open");
    setFeedback(null);
    const previousView = getViewVersion();
    try {
      const draft = await fetchDraft(item.id);
      if (previousView !== getViewVersion()) return false;
      if (draft.threadId) {
        const result = await restoreThread(draft.threadId);
        if (result !== "restored") {
          if (result === "unavailable") onUnavailable();
          return false;
        }
      } else {
        onStartNew();
        setSelected(null);
      }
      clearReply();
      setDraftReady(true);
      draftThreadIdRef.current = draft.threadId;
      autosave.bind({ composer: draft.composer, threadId: draft.threadId, saved: draftRef(draft) }, true);
      setComposer(draft.composer);
      setUnavailable(draft.unavailableAttachmentIds);
      const failed = draft.sendStatus === "failed";
      setRetryFailed(failed);
      if (draft.sendStatus && !failed) {
        // 其他设备已提交这版草稿，只查该版的发送结果。
        saveSendIntent({ key: "draft:" + draft.sendKey, fingerprint: "", jobId: null });
        setFeedback(t("draftPendingSend"));
      } else {
        setFeedback(t(failed ? "draftSendFailed" : "draftRestored"));
      }
      return true;
    } finally {
      lockedRef.current = Boolean(pendingIntentRef.current);
      setBusy(current => current === "draft-open" ? null : current);
    }
  };

  const canSaveDraft = (draftGuard.dirty || autoSaveStatus === "saved") && !pendingSend &&
    !unavailableAttachmentIds.length && hasDraftContent(composer);

  async function saveVersion() {
    if (composer.mode === "reply" && !selected) throw new Error("missing_reply_thread");
    const snapshot = getViewVersion();
    const saved = await autosave.flush(retryFailed);
    if (snapshot !== getViewVersion()) throw new Error("draft_view_changed");
    return saved;
  }

  const saveDraft = async () => {
    if (lockedRef.current || !canSaveDraft) return;
    lockedRef.current = true;
    setBusy("draft-save");
    setFeedback(null);
    try {
      await saveVersion();
      resetEditor();
      setFeedback(t("draftSaved"));
    } catch (error) {
      setFeedback(t(draftErrorKey(error, "draftSaveFailed")));
    } finally {
      lockedRef.current = false;
      setBusy(current => current === "draft-save" ? null : current);
    }
  };

  const uploadFiles = useCallback(async (files: File[]) => {
    if (!files) return;
    if (composer.attachments.length + files.length > 10) { setFeedback("一封邮件最多添加 10 个附件。"); return; }
    setBusy("attachment"); setFeedback(null);
    const viewVersion = getViewVersion();
    try {
      const uploaded = [] as ComposerState["attachments"];
      for (const file of Array.from(files)) {
        const base64 = await fileToBase64(file);
        const receipt = await requestMailJson<{ attachmentId: string; filename: string }>("/api/mail/attachments", {
          method: "POST", body: JSON.stringify({ filename: file.name, contentType: file.type, base64 }),
        });
        uploaded.push({ id: receipt.attachmentId, name: receipt.filename });
      }
      // 转交或切换会话后，迟到的附件不能进入另一封邮件的编辑器。
      if (viewVersion !== getViewVersion()) return;
      setComposer((current) => ({ ...current, attachments: [...current.attachments, ...uploaded], attachmentIds: [...current.attachmentIds, ...uploaded.map((item) => item.id)] }));
      if (uploaded.length > 0) draftGuard.setDirty(true);
    } catch (error) {
      if (viewVersion === getViewVersion()) setFeedback(error instanceof Error ? error.message : "附件没有上传完成。");
    } finally { setBusy((current) => current === "attachment" ? null : current); }
  }, [composer.attachments.length, draftGuard, getViewVersion, setBusy, setFeedback]);

  const send = async () => {
    if (sending.current || (lockedRef.current && !pendingIntentRef.current)) return;
    if (unavailableAttachmentIds.length && !pendingIntentRef.current) {
      setFeedback(t("draftAttachmentExpired"));
      return;
    }
    sending.current = true;
    lockedRef.current = true;
    setBusy("send"); setFeedback("邮件正在发送，请稍候…");
    try {
      if (composer.mode === "reply" && !selected) throw new Error("请先打开原会话，再发送这封回复。");
      // 停笔计时结束前直接发送也要先存稿。核对发件任务时关页仍可从草稿箱找回同一版本。
      if (!pendingIntentRef.current && (draftGuard.dirty || retryFailed)) {
        try { await saveVersion(); }
        catch (error) { setFeedback(t(draftErrorKey(error, "draftSaveFailed"))); return; }
      }
      autosave.pause();
      const draft: Omit<OutboundMessageInput, "idempotencyKey"> = {
        threadId: composer.mode === "reply" ? selected?.id : undefined,
        to: composer.to.split(/[;,\n]/).map((item) => item.trim()).filter(Boolean),
        // 保留空数组，让原本未抄送的待确认邮件仍可按原指纹核对。
        cc: [],
        bcc: composer.bcc.split(/[;,\n]/).map((item) => item.trim()).filter(Boolean),
        subject: composer.subject,
        textBody: composer.body,
        htmlBody: "",
        attachmentIds: composer.attachmentIds,
      };
      const result = await runMailSendFlow({
        draft, signatureVersion: input.signatureVersion, pendingIntent: pendingIntentRef.current,
        draftKey: autosave.saved?.sendKey ? "draft:" + autosave.saved.sendKey : undefined,
        checkOnly: pendingIntentRef.current?.fingerprint === "",
        saveIntent: saveSendIntent, viewerId,
      });
      if (result === "sent") {
        resetEditor();
        await loadThreads(filters, { skipDraftGuard: true });
        setFeedback("邮件已在公司邮箱的“已发送”中确认。");
      } else if (result === "review_recipients") {
        setFeedback(t("reviewRecipientsAfterCcRemoval"));
      } else if (result === "partial_failed") {
        setFeedback("公司邮箱的发送结果需要人工核对，请勿再次发送这封邮件。");
      } else {
        setFeedback("发送结果仍在确认中，点击“继续核对”可查看原任务。");
      }
    } catch (error) {
      if (!pendingIntentRef.current && autosave.saved?.sendKey) setRetryFailed(true);
      setFeedback(error instanceof Error ? error.message : "邮件没有发送完成。");
    } finally {
      sending.current = false;
      lockedRef.current = Boolean(pendingIntentRef.current);
      if (!lockedRef.current) autosave.resume();
      setBusy(null);
    }
  };

  const startNew = useCallback(async () => {
    if (!await draftGuard.canDiscard()) return false;
    // 先取消待返回的旧详情，再显示新邮件，防止正文和收件人被恢复成旧会话。
    resetEditor();
    setFeedback(null);
    return true;
  }, [draftGuard, resetEditor, setFeedback]);

  const updateComposer = useCallback((next: ComposerState) => {
    if (lockedRef.current) return;
    setDraftReady(true);
    // 人工输入即刻推进编辑版本，已经在途的建议不能覆盖这些修改。
    draftEditVersion.current += 1;
    draftGuard.setDirty(true);
    setComposer(next);
  }, [draftGuard, lockedRef]);

  const onDraftDeleted = (id: string) => {
    if (autosave.saved?.id === id) resetEditor();
  };

  // 草稿箱能按版本找回已确认入队的任务。离开核对页不应锁死其他草稿，
  // 但还没查到任务的普通发送必须继续保留本地发送标识。
  const returnPendingToFolder = () => {
    const intent = pendingIntentRef.current;
    const saved = autosave.saved;
    if (sending.current || !saved || !intent || intent.key !== "draft:" + saved.sendKey ||
        (!intent.jobId && intent.fingerprint !== "")) return;
    saveSendIntent(null);
    lockedRef.current = false;
    resetEditor();
    setFeedback(null);
  };
  return {
    composer, pendingSend, send, setComposer, startNew, updateComposer, uploadFiles,
    getDraftEditVersion, clearReply, saveDraft, canSaveDraft, openDraft, onDraftDeleted, unavailableAttachmentIds,
    returnPendingToFolder, autoSaveStatus,
    flushBeforeListing: () => autosave.saveBeforeListing(),
  };
}
