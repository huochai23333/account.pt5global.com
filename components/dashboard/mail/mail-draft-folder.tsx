"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import type { MailDraftSummary } from "@/lib/mail/mail-draft-types";
import { discardDraft, draftErrorKey } from "./mail-draft-requests";
import { MailDraftList } from "./mail-draft-list";
import { requestMailJson } from "./mail-workspace-request";

type DraftPage = { drafts: MailDraftSummary[]; totalCount: number };

export function MailDraftFolder(props: {
  busy: boolean;
  onNew: () => void;
  onDeleted: (id: string) => void;
  onOpen: (draft: MailDraftSummary) => Promise<boolean>;
}) {
  const t = useTranslations("MailWorkspace");
  const confirm = useDashboardConfirm();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<DraftPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const [working, setWorking] = useState(false);
  const action = useRef(false);
  const current = useRef<AbortController | null>(null);

  const refresh = useCallback(async (number: number, background = false) => {
    if (background && current.current) return;
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    if (!background) setResult(null);
    setFailed(false);
    try {
      const read = (n: number) => requestMailJson<DraftPage>(`/api/mail/drafts?page=${n}`, {
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
      });
      let data = await read(number);
      // 删除本页最后一封或回复失去权限后，回到有效的最后一页。
      const valid = Math.min(number, Math.max(1, Math.ceil(data.totalCount / 20)));
      if (valid !== number) data = await read(valid);
      if (request.signal.aborted) return;
      setResult(data);
      setPage(valid);
    } catch {
      if (request.signal.aborted) return;
      setResult(null);
      setFailed(true);
    } finally {
      if (current.current === request) current.current = null;
    }
  }, []);

  useEffect(() => {
    void refresh(1);
    return () => current.current?.abort();
  }, [refresh]);

  useEffect(() => {
    // 共享邮箱转交后重新检查草稿摘要，隐藏不再有权访问的回复。
    const recheck = () => {
      if (document.visibilityState === "visible" && !action.current) void refresh(page, true);
    };
    const timer = window.setInterval(recheck, 15_000);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [page, refresh]);

  async function act(draft: MailDraftSummary, remove: boolean) {
    if (action.current || props.busy) return;
    action.current = true;
    setWorking(true);
    setFeedback(null);
    try {
      if (remove) {
        if (!await confirm({
          title: t("draftDeleteTitle"), description: t("draftDeleteDescription"), tone: "danger",
        })) return;
        await discardDraft(draft);
        props.onDeleted(draft.id);
        setFeedback({ error: false, message: t("draftDeleted") });
      } else if (await props.onOpen(draft)) {
        return;
      }
    } catch (error) {
      setFeedback({ error: true, message: t(draftErrorKey(error, remove ? "draftDeleteFailed" : "draftOpenFailed")) });
    } finally {
      action.current = false;
      setWorking(false);
    }
    await refresh(page);
  }

  return (
    <>
      {feedback && <FeedbackNotice tone={feedback.error ? "error" : "success"}>{feedback.message}</FeedbackNotice>}
      <MailDraftList
        busy={working || props.busy}
        drafts={result?.drafts ?? []}
        failed={failed}
        loading={!result && !failed}
        onDelete={(draft) => void act(draft, true)}
        onNew={props.onNew}
        onOpen={(draft) => void act(draft, false)}
        onPage={(n) => void refresh(n)}
        page={page}
        totalCount={result?.totalCount ?? 0}
      />
    </>
  );
}
