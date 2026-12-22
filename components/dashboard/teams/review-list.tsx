"use client";

import { History, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { TeamReviewQueue } from "@/lib/admin-reviews";
import type { TeamRequest } from "@/lib/wholesale-teams";
import { DashboardPagedRecords } from "../dashboard-paged-records";
import { DashboardAccessState, type DashboardActionFeedback } from "../dashboard-page-shell";
import { DashboardSearchInput } from "../dashboard-section-panel";
import { EmptyState, FeedbackNotice } from "../dashboard-shared-ui";
import { teamSearch } from "./team-display";
import { TeamReviewDialog } from "./review-dialog";
import { TeamReviewRow } from "./review-row";

type Selection = { row: TeamRequest; approve: boolean };

export function TeamReviewList({ onReadback, queue }: {
  onReadback: (queue: TeamReviewQueue | null) => void;
  queue: TeamReviewQueue | null;
}) {
  const router = useRouter();
  const t = useTranslations("Teams.review");
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [feedback, setFeedback] = useState<DashboardActionFeedback>(null);
  const [refreshing, startRefresh] = useTransition();

  if (!queue) {
    return (
      <DashboardAccessState
        actionLabel={refreshing ? t("refreshing") : t("retry")}
        description={feedback?.message ?? t("unavailableHint")}
        kind={refreshing ? "loading" : "error"}
        onAction={() => { if (!refreshing) startRefresh(() => router.refresh()); }}
        title={t("unavailable")}
      />
    );
  }

  const rows = queue.requests.filter((row) =>
    (row.status !== "pending") === history &&
    teamSearch(query, row.member_name, row.member_email, row.requester_name, row.from_team_name,
      row.to_team_name, row.reviewer_name, row.reason, row.review_note),
  );
  if (history) {
    // 一份很早提交的申请可能刚刚处理，历史按处理时间倒序排列。
    rows.sort((a, b) => Date.parse(b.reviewed_at ?? b.created_at) - Date.parse(a.reviewed_at ?? a.created_at));
  }

  return (
    <div className="min-w-0 space-y-4">
      {feedback && <FeedbackNotice tone={feedback.tone}>{feedback.message}</FeedbackNotice>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[false, true].map((isHistory) => (
            <Button
              aria-pressed={history === isHistory}
              key={String(isHistory)}
              onClick={() => setHistory(isHistory)}
              size="compact"
              type="button"
              variant={history === isHistory ? "primary" : "outline"}
            >
              {isHistory ? <History /> : <UsersRound />}
              {t(isHistory ? "history" : "pending")}
            </Button>
          ))}
        </div>
        <DashboardSearchInput
          ariaLabel={t("search")}
          className="min-w-0 flex-1 basis-56 sm:ml-auto sm:max-w-sm"
          onChange={setQuery}
          placeholder={t("search")}
          value={query}
        />
      </div>
      {rows.length ? (
        <DashboardPagedRecords items={rows} queryKey={JSON.stringify([history, query])}>
          {(page) => (
            <div className="divide-y divide-border-subtle overflow-hidden rounded-surface-panel border border-border-subtle bg-surface-interactive">
              {page.map((row) => (
                <TeamReviewRow key={row.id} onSelect={(approve) => {
                  setFeedback(null);
                  setSelection({ row, approve });
                }} row={row} />
              ))}
            </div>
          )}
        </DashboardPagedRecords>
      ) : (
        <EmptyState
          description={query.trim() ? t("searchHint") : t(history ? "historyHint" : "pendingHint")}
          icon={history ? <History /> : <UsersRound />}
          title={query.trim() ? t("noResults") : t(history ? "emptyHistory" : "emptyPending")}
        />
      )}
      {selection && (
        <TeamReviewDialog
          {...selection}
          onClose={() => setSelection(null)}
          onResult={(next, message) => {
            setSelection(null);
            setFeedback(message);
            onReadback(next);
          }}
          queue={queue}
        />
      )}
    </div>
  );
}
