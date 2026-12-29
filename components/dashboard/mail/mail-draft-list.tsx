"use client";

import { FilePenLine, LoaderCircle, Paperclip, Plus, RefreshCw, Reply, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { DashboardPaginationFooter } from "@/components/dashboard/dashboard-collection-section";
import { Button, InteractiveButton } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Surface } from "@/components/ui/surface";
import { getDashboardPaginationState } from "@/lib/dashboard-pagination";
import type { MailDraftSummary } from "@/lib/mail/mail-draft-types";

import { formatMailTime } from "./mail-display";

export function MailDraftList(props: {
  drafts: MailDraftSummary[];
  totalCount: number;
  page: number;
  loading: boolean;
  failed: boolean;
  busy: boolean;
  onPage: (page: number) => void;
  onOpen: (draft: MailDraftSummary) => void;
  onDelete: (draft: MailDraftSummary) => void;
  onNew: () => void;
}) {
  const t = useTranslations("MailWorkspace");
  const pagination = getDashboardPaginationState(props.totalCount, props.page, 20);
  const pending = props.busy || props.loading;
  const refresh = () => props.onPage(props.page);

  return (
    <Surface aria-busy={props.loading} data-testid="mail-draft-list" padding={null}>
      <header className="flex flex-wrap items-center gap-2 border-b border-border-subtle p-3 sm:p-4">
        <h2 className="mr-auto flex items-center gap-2 text-lg font-bold text-content-strong">
          <FilePenLine aria-hidden="true" className="size-5" />
          {t("workspaceDrafts")}
        </h2>
        <Button
          aria-label={t("refreshDrafts")}
          disabled={pending}
          onClick={refresh}
          size="icon-compact"
          type="button"
          variant="outline"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
        </Button>
        <Button disabled={props.busy} onClick={props.onNew} size="compact" type="button">
          <Plus aria-hidden="true" className="size-4" />
          {t("newMail")}
        </Button>
      </header>
      {props.loading ? (
        <p className="flex min-h-48 items-center justify-center gap-2 text-sm text-content-muted" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          {t("draftLoading")}
        </p>
      ) : props.failed ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-4 text-center text-sm">
          <p className="text-status-danger" role="alert">{t("draftLoadFailed")}</p>
          <Button disabled={props.busy} onClick={refresh} size="compact" type="button" variant="outline">
            {t("secondaryRetry")}
          </Button>
        </div>
      ) : props.drafts.length === 0 ? (
        <div
          className="flex min-h-56 flex-col items-center justify-center gap-2 p-5 text-center text-content-muted"
          data-testid="mail-draft-empty"
        >
          <FilePenLine aria-hidden="true" className="mb-1 size-8" />
          <p className="font-semibold text-content-strong">{t("draftEmpty")}</p>
          <p className="max-w-sm text-sm leading-6">{t("draftEmptyHint")}</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border-subtle px-2 sm:px-3">
            {props.drafts.map((draft) => {
              const subject = draft.subject.trim() || t("draftNoSubject");
              // 正在核对发送结果时仍要能打开原稿，不能删除关联任务所需的记录。
              const locked = Boolean(draft.sendStatus && draft.sendStatus !== "failed");
              return (
                <li className="flex min-w-0 items-center gap-1 py-1.5 sm:gap-3" key={draft.id}>
                  <InteractiveButton
                    className="flex min-w-0 flex-1 flex-col gap-1 rounded-surface-inset px-2 py-2.5 text-left hover:bg-surface-inset sm:px-3"
                    data-testid={`mail-draft-open-${draft.id}`}
                    disabled={props.busy}
                    onClick={() => props.onOpen(draft)}
                    type="button"
                  >
                    <span className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="min-w-0 flex-1 basis-44 truncate text-sm font-semibold text-content-strong">
                        {subject}
                      </span>
                      <time className="text-xs text-content-muted" dateTime={draft.updatedAt}>
                        {formatMailTime(draft.updatedAt)}
                      </time>
                    </span>
                    <span className="w-full truncate text-xs text-content-muted">
                      {draft.to.trim() ? t("draftRecipient", { to: draft.to }) : t("draftNoRecipient")}
                    </span>
                    {draft.preview ? (
                      <span className="w-full truncate text-sm text-content-muted">{draft.preview}</span>
                    ) : null}
                    {draft.threadId || draft.attachmentCount > 0 || draft.sendStatus ? (
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-content-muted">
                        {draft.threadId ? (
                          <span className="inline-flex items-center gap-1">
                            <Reply aria-hidden="true" className="size-3.5" />
                            {t("draftReply")}
                          </span>
                        ) : null}
                        {draft.attachmentCount > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip aria-hidden="true" className="size-3.5" />
                            {t("draftAttachments", { count: draft.attachmentCount })}
                          </span>
                        ) : null}
                        {draft.sendStatus ? (
                          <StatusBadge tone={locked ? "warning" : "danger"}>
                            {t(locked ? "draftCheckStatus" : "draftFailedStatus")}
                          </StatusBadge>
                        ) : null}
                      </span>
                    ) : null}
                  </InteractiveButton>
                  <Button
                    aria-label={t("deleteDraftNamed", { subject })}
                    data-testid={`mail-draft-delete-${draft.id}`}
                    disabled={props.busy || locked}
                    onClick={() => props.onDelete(draft)}
                    size="icon"
                    title={t(locked ? "draftPendingSend" : "deleteDraft")}
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="px-4 pb-4">
            <DashboardPaginationFooter
              {...pagination}
              onNextPage={() => props.onPage(pagination.page + 1)}
              onPreviousPage={() => props.onPage(pagination.page - 1)}
              pending={pending}
            />
          </div>
        </>
      )}
    </Surface>
  );
}
