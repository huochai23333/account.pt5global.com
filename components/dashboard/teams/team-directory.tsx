import { AlarmClock, ArrowRight, Crown, UserRound, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Button, InteractiveButton } from "@/components/ui/button";
import { MetaGrid, MetaItem, RecordCard } from "@/components/ui/data-display";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Team, TeamBoard, TeamPerson, TeamStats } from "@/lib/wholesale-teams";
import { EmptyState } from "../dashboard-feedback";
import { DashboardOperationalSummary } from "../dashboard-operational-summary";
import { DashboardPagedRecords } from "../dashboard-paged-records";
import { DashboardListSection } from "../dashboard-section-panel";
import type { TeamEditor } from "./team-dialog-frame";
import { getTeamDirectory, getTeamReferences, summarizePeople, teamSearch, useTeamFormats } from "./team-display";

export function TeamDirectory({
  board,
  query,
  onSelect,
}: {
  board: TeamBoard;
  query: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("Teams.ui");
  const { money } = useTeamFormats();
  const directory = useMemo(() => getTeamDirectory(board), [board]);
  const references = useMemo(() => getTeamReferences(board.destinations), [board.destinations]);
  const teams = directory.filter(
    ({ team, members }) =>
      teamSearch(query, team.name, team.description, references.get(team.id)) ||
      members.some((member) => teamSearch(query, member.name, member.email)),
  );
  if (!teams.length) {
    return (
      <EmptyState
        icon={<UsersRound />}
        title={t(directory.length ? "noResults" : "noTeams")}
        description={t(directory.length ? "changeFilters" : "noTeamsHint")}
      />
    );
  }

  return (
    <DashboardListSection ariaLabel={t("teams")}>
      <DashboardPagedRecords items={teams} queryKey={query}>
        {(page) => (
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            {page.map(({ team, leader, members, stats }) => (
              <RecordCard key={team.id} className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="min-w-0 text-lg font-bold text-content-strong">{team.name}</h3>
                    {references.has(team.id) && (
                      <span className="text-sm text-content-muted">{references.get(team.id)}</span>
                    )}
                  </div>
                  <StatusBadge tone="info">
                    <UsersRound className="size-3.5" />
                    {t("peopleCount", { count: members.length })}
                  </StatusBadge>
                </div>
                <div className="space-y-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <Crown className="size-4 shrink-0" />
                    {leader?.name ?? t("unknown")}
                  </p>
                  {references.has(team.id) && leader?.email && (
                    <p className="text-sm text-content-muted">{leader.email}</p>
                  )}
                  {team.description && (
                    <p className="line-clamp-2 whitespace-pre-wrap text-sm leading-6 text-content-muted">
                      {team.description}
                    </p>
                  )}
                </div>
                <MetaGrid className="mt-auto grid-cols-2 border-t border-border-subtle pt-3 xl:grid-cols-2">
                  <MetaItem label={t("leads")}>{stats.leads}</MetaItem>
                  <MetaItem label={t("customers")}>{stats.customers}</MetaItem>
                  <MetaItem label={t("sales_rmb")}>{money(stats.sales_rmb)}</MetaItem>
                  <MetaItem label={t("commission_rmb")}>{money(stats.commission_rmb)}</MetaItem>
                </MetaGrid>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge tone={stats.overdue ? "warning" : "neutral"}>
                    <AlarmClock className="size-3.5" />
                    {t("overdueCount", { count: stats.overdue })}
                  </StatusBadge>
                  <Button
                    data-testid={`team-open-${team.id}`}
                    onClick={() => onSelect(team.id)}
                    size="compact"
                    variant="outline"
                  >
                    {t("manage")}
                    <ArrowRight className="size-4" />
                  </Button>
                </div>
              </RecordCard>
            ))}
          </div>
        )}
      </DashboardPagedRecords>
    </DashboardListSection>
  );
}

const primary = ["leads", "customers", "orders", "sales_rmb"] as const;
const secondary = [
  "late",
  "overdue",
  "expiring",
  "small_orders",
  "waiting_orders",
  "profit_rmb",
  "commission_rmb",
  "unsettled",
  "pending_rmb",
] as const;

export function TeamSummary({ people }: { people: TeamPerson[] }) {
  const t = useTranslations("Teams.ui");
  const { money } = useTeamFormats();
  const stats = summarizePeople(people);
  function item(key: keyof TeamStats) {
    return {
      id: key,
      label: t(key),
      value: key.endsWith("_rmb") ? money(stats[key]) : stats[key],
      icon:
        ["late", "overdue", "expiring"].includes(key) && stats[key] ? (
          <AlarmClock className="size-4 text-status-warning" />
        ) : undefined,
    };
  }
  return (
    <DashboardOperationalSummary
      primaryItems={primary.map(item)}
      secondaryItems={secondary.map(item)}
      meta={{ label: t("scope"), value: t("historyHint") }}
    />
  );
}

type PeopleProps = {
  board: TeamBoard;
  people: TeamPerson[];
  team?: Team;
  query: string;
  onEdit: (editor: TeamEditor) => void;
  onDetail: (id: string, filter?: "overdue") => void;
};

export function TeamPeople({ board, people, team, query, onEdit, onDetail }: PeopleProps) {
  const t = useTranslations("Teams.ui");
  const { money, date } = useTeamFormats();
  const visible = people
    .filter((person) => teamSearch(query, person.name, person.email))
    .sort((a, b) => Number(b.role === "manager") - Number(a.role === "manager"));

  function actions(person: TeamPerson) {
    const id = person.user_id;
    return (
      <div className="flex min-w-0 flex-wrap gap-2">
        {person.stats && (
          <Button
            data-testid={`team-detail-${id}`}
            onClick={() => onDetail(id)}
            size="compact"
            variant="outline"
          >
            {t("details")}
          </Button>
        )}
        {team && person.role === "salesman" && (
          <>
            {person.status === "active" && board.destinations.length > 1 && (
              <Button
                data-testid={`team-transfer-${id}`}
                onClick={() => onEdit({ kind: "transfer", person })}
                size="compact"
                variant="outline"
              >
                {t("transfer")}
              </Button>
            )}
            <Button
              data-testid={`team-remove-${id}`}
              onClick={() => onEdit({ kind: "remove", person })}
              size="compact"
              variant="danger"
            >
              {t("remove")}
            </Button>
          </>
        )}
        {!team &&
          board.is_admin &&
          person.status === "active" &&
          (person.role === "manager" ? (
            <Button size="compact" onClick={() => onEdit({ kind: "create", leader: person })}>
              {t("create")}
            </Button>
          ) : (
            <Button
              size="compact"
              disabled={!board.destinations.length}
              onClick={() => onEdit({ kind: "assign", person })}
            >
              {t("assign")}
            </Button>
          ))}
      </div>
    );
  }

  if (!visible.length) {
    return (
      <EmptyState
        icon={<UserRound />}
        title={t(query ? "noResults" : "noMembers")}
        description={t(query ? "changeFilters" : team ? "addHint" : "allAssigned")}
      />
    );
  }
  return (
    <DashboardListSection ariaLabel={t(team ? "members" : "unassigned")}>
      <DashboardPagedRecords items={visible} queryKey={query}>
        {(page) => (
          <div className="grid gap-3">
            {page.map((person) => (
              <RecordCard key={person.user_id} className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-content-strong">{person.name}</h3>
                      <StatusBadge tone={person.role === "manager" ? "info" : "neutral"}>
                        {t(person.role)}
                      </StatusBadge>
                      {person.status !== "active" && <StatusBadge tone="danger">{t("inactive")}</StatusBadge>}
                    </div>
                    <p className="text-xs leading-5 text-content-muted">
                      {[person.email, person.joined_at && t("joined", { date: date(person.joined_at) })]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {actions(person)}
                </div>
                {person.stats && (
                  <MetaGrid className="grid-cols-2 border-t border-border-subtle pt-3 md:grid-cols-3 xl:grid-cols-6">
                    <MetaItem label={t("leads")}>{person.stats.leads}</MetaItem>
                    <MetaItem label={t("overdue")} className="relative">
                      {person.stats.overdue > 0 ? (
                        <InteractiveButton
                          aria-label={t("viewOverdue", { name: person.name, count: person.stats.overdue })}
                          className="inline-flex items-center gap-1 rounded-sm font-semibold text-status-warning underline-offset-4 after:absolute after:inset-0 hover:underline"
                          data-testid={`team-overdue-${person.user_id}`}
                          onClick={() => onDetail(person.user_id, "overdue")}
                          type="button"
                        >
                          {person.stats.overdue}
                          <ArrowRight aria-hidden className="size-3.5" />
                        </InteractiveButton>
                      ) : (
                        0
                      )}
                    </MetaItem>
                    <MetaItem label={t("customers")}>{person.stats.customers}</MetaItem>
                    <MetaItem label={t("orders")}>{person.stats.orders}</MetaItem>
                    <MetaItem label={t("sales_rmb")}>{money(person.stats.sales_rmb)}</MetaItem>
                    <MetaItem label={t("commission_rmb")}>{money(person.stats.commission_rmb)}</MetaItem>
                  </MetaGrid>
                )}
              </RecordCard>
            ))}
          </div>
        )}
      </DashboardPagedRecords>
    </DashboardListSection>
  );
}
