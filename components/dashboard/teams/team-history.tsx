import { ArrowUpRight, ClipboardList, History } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Locale } from "@/lib/locale";
import type { TeamBoard, TeamRequest } from "@/lib/wholesale-teams";
import { DashboardPagedRecords } from "../dashboard-paged-records";
import { DashboardListSection } from "../dashboard-section-panel";
import { EmptyState, formatDateTime } from "../dashboard-shared-ui";
import { TeamReviewRow } from "./review-row";
import { teamSearch } from "./team-display";

export function TeamRequests({
  admin,
  requests,
  query,
}: {
  admin: boolean;
  requests: TeamRequest[];
  query: string;
}) {
  const t = useTranslations("Teams.ui");
  const [status, setStatus] = useState<"all" | TeamRequest["status"]>("all");
  const rows = requests
    .filter(
      (row) =>
        (status === "all" || row.status === status) &&
        teamSearch(
          query,
          row.member_name,
          row.requester_name,
          row.from_team_name,
          row.to_team_name,
          row.reason,
          row.review_note,
        ),
    )
    .sort(
      (a, b) =>
        Number(b.status === "pending") - Number(a.status === "pending") ||
        Date.parse(b.reviewed_at ?? b.created_at) - Date.parse(a.reviewed_at ?? a.created_at),
    );
  return (
    <DashboardListSection ariaLabel={t("requests")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["all", "pending", "approved", "rejected", "invalidated"] as const).map((value) => (
            <Button
              key={value}
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
              size="compact"
              type="button"
              variant={value === status ? "primary" : "outline"}
            >
              {t(value)}
            </Button>
          ))}
        </div>
        {admin && (
          <Link
            className={buttonVariants({ variant: "link", size: "compact" })}
            href="/admin/reviews?tab=teams"
          >
            {t("review")}
            <ArrowUpRight className="size-4" />
          </Link>
        )}
      </div>
      {rows.length ? (
        <DashboardPagedRecords items={rows} queryKey={JSON.stringify([query, status])}>
          {(page) => (
            <div className="divide-y divide-border-subtle">
              {page.map((row) => (
                <TeamReviewRow key={row.id} row={row} />
              ))}
            </div>
          )}
        </DashboardPagedRecords>
      ) : (
        <EmptyState
          icon={<ClipboardList />}
          title={t("noRequests")}
          description={t(query || status !== "all" ? "changeFilters" : "noRequestsHint")}
        />
      )}
    </DashboardListSection>
  );
}

export function TeamEvents({ board, teamId, query }: { board: TeamBoard; teamId?: string; query: string }) {
  const t = useTranslations("Teams.ui");
  const locale = useLocale() as Locale;
  const names = new Map(board.destinations.map((team) => [team.id, team.name]));
  // 归档后不再是调组目的地，管理员仍可从最近一次命名记录识别原团队。
  for (const event of board.events) {
    if (!names.has(event.team_id) && typeof event.details.name === "string") {
      names.set(event.team_id, event.details.name);
    }
  }
  const rows = board.events
    .filter((event) => !teamId || event.team_id === teamId)
    .map((event) => {
      const { name, from_team_id: from, to_team_id: to, reason } = event.details;
      // 审计记录仅展示约定字段，不直接输出服务端的内部标识或原始 JSON。
      const kind = t.has(`events.${event.kind}`) ? t(`events.${event.kind}`) : t("event");
      const team = typeof name === "string" ? name : (names.get(event.team_id) ?? t("archived"));
      const route =
        ["add", "remove", "transfer", "successor_join"].includes(event.kind) && (from || to)
          ? [from, to]
              .map((id) => (typeof id === "string" ? (names.get(id) ?? t("archived")) : t("unassigned")))
              .join(" → ")
          : "";
      const note = typeof reason === "string" ? reason : "";
      return { event, team, kind, route, note };
    })
    .filter(({ event, team, kind, route, note }) =>
      teamSearch(query, team, kind, route, note, event.actor_name, event.member_name),
    )
    .sort((a, b) => Date.parse(b.event.created_at) - Date.parse(a.event.created_at));

  if (!rows.length)
    return (
      <EmptyState
        icon={<History />}
        title={t("noEvents")}
        description={t(query ? "changeFilters" : "noEventsHint")}
      />
    );

  return (
    <DashboardListSection ariaLabel={t("history")}>
      <DashboardPagedRecords items={rows} queryKey={query}>
        {(page) => (
          <div className="divide-y divide-border-subtle">
            {page.map(({ event, team, kind, route, note }) => (
              <article
                key={event.id}
                className="grid min-w-0 gap-2 py-4 text-sm leading-6 text-content-muted [overflow-wrap:anywhere] lg:grid-cols-[1fr_1fr_auto]"
              >
                <div className="min-w-0">
                  <StatusBadge tone="info">{kind}</StatusBadge>
                  <p className="mt-1 font-semibold text-content-strong">{team}</p>
                </div>
                <div className="min-w-0">
                  {event.member_name && (
                    <p className="font-semibold text-content-strong">{event.member_name}</p>
                  )}
                  {route && <p>{route}</p>}
                  {note && <p className="whitespace-pre-wrap">{note}</p>}
                </div>
                <div className="min-w-0 lg:text-right">
                  <p>{t("actor", { name: event.actor_name ?? t("unknown") })}</p>
                  <time dateTime={event.created_at}>{formatDateTime(event.created_at, locale)}</time>
                </div>
              </article>
            ))}
          </div>
        )}
      </DashboardPagedRecords>
    </DashboardListSection>
  );
}
