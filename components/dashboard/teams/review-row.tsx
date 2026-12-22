import { BadgeCheck, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Locale } from "@/lib/locale";
import type { TeamRequest } from "@/lib/wholesale-teams";
import { formatDateTime } from "../dashboard-shared-ui";

// 管理员在审核中心处理待审事项。组长在团队页查看自己提交的同一份申请，只显示当前状态。
export function TeamReviewRow({ row, onSelect }: { row: TeamRequest; onSelect?: (approve: boolean) => void }) {
  const t = useTranslations("Teams.review");
  const locale = useLocale() as Locale;
  const tones = { pending: "warning", approved: "success", rejected: "danger", invalidated: "neutral" } as const;
  return (
    <article
      className="grid min-w-0 gap-4 px-4 py-5 text-sm leading-6 text-content-muted [overflow-wrap:anywhere] lg:grid-cols-[1fr_1.4fr_minmax(210px,1fr)] lg:items-center lg:px-6"
      data-request-id={row.id}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-base text-content-strong">{row.member_name}</strong>
          <StatusBadge tone="info">{t(`kind.${row.kind}`)}</StatusBadge>
        </div>
        {row.member_email && <p>{row.member_email}</p>}
        <p className="font-medium text-content-strong">
          {t("move", { from: row.from_team_name ?? t("unassigned"), to: row.to_team_name ?? t("unassigned") })}
        </p>
      </div>
      <div className="min-w-0 space-y-1">
        <p>{t("requestedBy", { name: row.requester_name })}</p>
        <p className="text-xs">{formatDateTime(row.created_at, locale)}</p>
        {row.reason && <p className="whitespace-pre-wrap text-content-strong">{row.reason}</p>}
      </div>
      {row.status === "pending" && onSelect ? (
        <div className="flex flex-wrap gap-2 lg:justify-end">
          <Button onClick={() => onSelect(true)} size="compact" type="button" variant="success">
            <BadgeCheck />{t("approve")}
          </Button>
          <Button onClick={() => onSelect(false)} size="compact" type="button" variant="danger">
            <XCircle />{t("reject")}
          </Button>
        </div>
      ) : (
        <div className="min-w-0 space-y-1 lg:text-right">
          <StatusBadge tone={tones[row.status]}>{t(`status.${row.status}`)}</StatusBadge>
          {row.reviewer_name && <p>{t("reviewedBy", { name: row.reviewer_name })}</p>}
          {row.reviewed_at && <p className="text-xs">{formatDateTime(row.reviewed_at, locale)}</p>}
          {row.review_note && <p className="whitespace-pre-wrap text-content-strong">{row.review_note}</p>}
        </div>
      )}
    </article>
  );
}
