"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Field, Textarea } from "@/components/ui/form-controls";
import { reviewTeamRequest } from "@/lib/admin-review-mutations";
import type { TeamReviewQueue } from "@/lib/admin-reviews";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { teamErrorKey } from "@/lib/wholesale-team-client";
import type { TeamRequest } from "@/lib/wholesale-teams";
import { DashboardDialog } from "../dashboard-dialog";
import type { DashboardActionFeedback } from "../dashboard-page-shell";

export function TeamReviewDialog({ approve, onClose, onResult, queue, row }: {
  approve: boolean;
  onClose: () => void;
  onResult: (queue: TeamReviewQueue | null, feedback: DashboardActionFeedback) => void;
  queue: TeamReviewQueue;
  row: TeamRequest;
}) {
  const t = useTranslations("Teams.review");
  const errorT = useTranslations("Teams.errors");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const command = useRef<{ reason: string; requestId: string } | null>(null);
  const pending = queue.requests.some((request) => request.id === row.id && request.status === "pending");

  async function submit() {
    if (locked.current || !pending) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const supabase = getBrowserSupabaseClient();
      if (!supabase) throw new Error("team_unavailable");
      // 连击只发一次。重试同一决定时复用幂等键，备注变更后才视为新的提交。
      if (command.current?.reason !== reason.trim()) {
        command.current = { reason: reason.trim(), requestId: crypto.randomUUID() };
      }
      const result = await reviewTeamRequest(supabase, {
        ...command.current, reviewerId: queue.viewer_id, row, approve,
      });
      if (result.confirmed) {
        onResult(result.queue, {
          tone: "success", message: t(approve ? "approved" : "rejected", { name: row.member_name }),
        });
        return;
      }

      const message = !result.queue || !result.failure
        ? t("unconfirmed")
        : errorT(teamErrorKey(result.failure));
      if (result.queue?.requests.some((request) => request.id === row.id && request.status === "pending")) {
        setError(message);
      } else {
        // 申请已被处理、已失效或无法读回时，禁止用旧弹窗再次提交。
        onResult(result.queue, { tone: "error", message });
      }
    } catch (cause) {
      setError(errorT(teamErrorKey(cause)));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <DashboardDialog
      actions={
        <>
          <Button disabled={busy} onClick={onClose} size="compact" type="button" variant="outline" wrap>
            {t("cancel")}
          </Button>
          <Button
            disabled={!pending}
            loading={busy}
            onClick={() => void submit()}
            size="compact"
            type="button"
            variant={approve ? "success" : "danger"}
            wrap
          >
            {t(approve ? "confirmApprove" : "confirmReject")}
          </Button>
        </>
      }
      onOpenChange={(open) => { if (!open && !locked.current) onClose(); }}
      open
      title={t(approve ? "approveTitle" : "rejectTitle")}
    >
      <div className="min-w-0 space-y-4 text-sm leading-6 text-content-muted [overflow-wrap:anywhere]">
        <div className="space-y-1 rounded-control-default bg-surface-inset p-4">
          <p className="font-semibold text-content-strong">{row.member_name}</p>
          {row.member_email && <p>{row.member_email}</p>}
          <p className="font-semibold text-content-strong">
            {t("move", { from: row.from_team_name ?? t("unassigned"), to: row.to_team_name ?? t("unassigned") })}
          </p>
          <p>{t("requestedBy", { name: row.requester_name })}</p>
          {row.reason && <p className="whitespace-pre-wrap">{row.reason}</p>}
        </div>
        <p>{t(approve ? "approveImpact" : "rejectImpact")}</p>
        <Field label={t("note")}>
          <Textarea
            disabled={busy || !pending}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("noteHint")}
            rows={3}
            value={reason}
          />
        </Field>
        {(!pending || error) && (
          <FeedbackNotice tone="error">{pending ? error : t("stale")}</FeedbackNotice>
        )}
      </div>
    </DashboardDialog>
  );
}
