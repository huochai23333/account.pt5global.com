"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useTranslations } from "next-intl";

import type { MailThreadDetail, MailThreadQuery, OutboundMessageInput } from "@/lib/mail/mail-types";
import type { MailDraftContent, MailDraftRef, MailDraftSummary } from "@/lib/mail/mail-draft-types";

import { draftErrorKey, draftRef, fetchDraft, persistDraft } from "./mail-draft-requests";
import { readMailDraft, writeMailDraft } from "./mail-draft-storage";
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
  const savedRef = useRef<MailDraftRef | undefined>(undefined);
  const sending = useRef(false);
  const retryFailed = useRef(false);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const unavailableAttachmentIds = unavailable.filter(id => composer.attachmentIds.includes(id));
  const draftThreadIdRef = useRef<string | null>(null);
  const draftEditVersion = useRef(0);
  const getDraftEditVersion = useCallback(() => draftEditVersion.current, []);
  const [draftReady, setDraftReady] = useState(false);
  const clearReply = useCallback(() => {
    // 回复草稿含会话主题和客户地址。失去查看权限后，也清除同一封的页面备份。
    draftEditVersion.current += 1;
    draftThreadIdRef.current = null;
    savedRef.current = undefined;
    retryFailed.current = false;
    setUnavailable([]);
    writeMailDraft(viewerId, null);
    setComposer(EMPTY_COMPOSER);
    setAiDraft("");
    setDirty(false);
  }, [setAiDraft, setDirty, viewerId]);

  useEffect(() => {
    const saved = readMailDraft(viewerId);
    const intent = readMailSendIntent(viewerId);
    // 在草稿去掉旧地址前把标记绑定到原发送标识，刷新后仍须先核对该任务。
    if (intent?.jobId === null && saved?.hadCc) {
      intent.legacyCcRemoved = true;
      writeMailSendIntent(viewerId, intent);
    }
    pendingIntentRef.current = intent;
    lockedRef.current = Boolean(intent);
    setPendingSend(Boolean(intent));
    if (!saved) {
      setDraftReady(true);
      return;
    }
    // 刷新时先确认回复还能访问，再展示会话地址和草稿，拒绝时不短暂露出旧内容。
    setDirty(true);
    let active = true;
    const editVersion = draftEditVersion.current;
    const restore = saved.composer.mode === "reply"
      ? (saved.threadId ? restoreThread(saved.threadId) : Promise.resolve("unavailable"))
      : Promise.resolve("restored");
    const viewVersion = getViewVersion();
    void restore.then((result) => {
      if (!active) return;
      if (editVersion === draftEditVersion.current && viewVersion === getViewVersion()) {
        if (result === "unavailable") {
          clearReply();
          onUnavailable();
        } else if (result === "restored") {
          draftThreadIdRef.current = saved.threadId;
          savedRef.current = saved.saved;
          setComposer(saved.composer);
          setDirty(true);
        } else {
          // 断网不能当作已获授权，也不应把本地备份当成空白稿覆盖。
          return;
        }
      }
      setDraftReady(true);
    });
    return () => { active = false; };
  }, [viewerId, setDirty, restoreThread, clearReply, onUnavailable, getViewVersion, lockedRef]);

  useEffect(() => {
    if (!draftReady) return;
    if (draftGuard.dirty || pendingSend) writeMailDraft(viewerId, {
      composer, threadId: selected?.id ?? draftThreadIdRef.current, saved: savedRef.current,
    });
    else writeMailDraft(viewerId, null);
  }, [composer, draftGuard.dirty, draftReady, pendingSend, viewerId, selected?.id]);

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
      savedRef.current = draftRef(draft);
      setComposer(draft.composer);
      setUnavailable(draft.unavailableAttachmentIds);
      retryFailed.current = draft.sendStatus === "failed";
      if (draft.sendStatus && !retryFailed.current) {
        // 其他设备已提交这版草稿，只查该版的发送结果。
        saveSendIntent({ key: "draft:" + draft.sendKey, fingerprint: "", jobId: null });
        setFeedback(t("draftPendingSend"));
      } else {
        setFeedback(t(retryFailed.current ? "draftSendFailed" : "draftRestored"));
      }
      return true;
    } finally {
      lockedRef.current = Boolean(pendingIntentRef.current);
      setBusy(current => current === "draft-open" ? null : current);
    }
  };

  const canSaveDraft = draftGuard.dirty && !pendingSend && !unavailableAttachmentIds.length &&
    Boolean(composer.to.trim() || composer.bcc.trim() || composer.subject.trim() ||
      composer.body.trim() || composer.attachmentIds.length);

  async function saveVersion() {
    const threadId = composer.mode === "reply" ? selected?.id : null;
    if (threadId === undefined) throw new Error("missing_reply_thread");
    const snapshot = getViewVersion();
    // 丢回执后再次保存仍使用同一编号，数据库按编号和版本判断是否已写入。
    const ref = savedRef.current ??= { id: crypto.randomUUID(), revision: 0, sendKey: "" };
    writeMailDraft(viewerId, { composer, threadId, saved: ref });
    const saved = await persistDraft(ref, composer, threadId);
    if (snapshot !== getViewVersion()) throw new Error("draft_view_changed");
    savedRef.current = saved;
    retryFailed.current = false;
    writeMailDraft(viewerId, { composer, threadId, saved });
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
      // 同一已存版本共用一个发送键。改过正文或上次明确失败时先保存下一版。
      if (!pendingIntentRef.current && savedRef.current && (draftGuard.dirty || retryFailed.current)) {
        try { await saveVersion(); }
        catch (error) { setFeedback(t(draftErrorKey(error, "draftSaveFailed"))); return; }
      }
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
        draftKey: savedRef.current ? "draft:" + savedRef.current.sendKey : undefined,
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
      if (!pendingIntentRef.current && savedRef.current) retryFailed.current = true;
      setFeedback(error instanceof Error ? error.message : "邮件没有发送完成。");
    } finally {
      sending.current = false;
      lockedRef.current = Boolean(pendingIntentRef.current);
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
    writeMailDraft(viewerId, { composer: next, threadId: selected?.id ?? draftThreadIdRef.current, saved: savedRef.current });
  }, [draftGuard, viewerId, selected?.id, lockedRef]);

  const onDraftDeleted = (id: string) => {
    if (savedRef.current?.id === id) resetEditor();
  };

  // 草稿箱能按版本找回已确认入队的任务。离开核对页不应锁死其他草稿，
  // 但还没查到任务的普通发送必须继续保留本地发送标识。
  const returnPendingToFolder = () => {
    const intent = pendingIntentRef.current;
    const saved = savedRef.current;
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
    returnPendingToFolder,
  };
}
