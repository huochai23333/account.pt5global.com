"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  ClipboardList,
  History,
  Plus,
  RefreshCw,
  UserRound,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { useSupabaseAuthSync } from "@/lib/use-supabase-auth-sync";
import type { Team, TeamBoard } from "@/lib/wholesale-teams";
import { EmptyState } from "../dashboard-feedback";
import { DashboardPageShell, DashboardAccessState } from "../dashboard-page-shell";
import { DashboardSectionHeader } from "../dashboard-section-header";
import { DashboardListHeader, DashboardSectionPanel } from "../dashboard-section-panel";
import { DashboardSegmentedTabs, type DashboardSegmentedTabOption } from "../dashboard-segmented-tabs";
import { MemberDialog } from "./member-dialog";
import { TeamEditorDialog } from "./team-dialog";
import type { TeamEditor } from "./team-dialog-frame";
import { TeamDirectory, TeamPeople, TeamSummary } from "./team-directory";
import { TeamFilters } from "./team-filters";
import { TeamEvents, TeamRequests } from "./team-history";
import { useTeamBoard } from "./use-team-board";

type Tab = "directory" | "unassigned" | "requests" | "history";

export function TeamsClient({ initialData }: { initialData: TeamBoard }) {
  const router = useRouter();
  const t = useTranslations("Teams.ui");
  const [viewerId, setViewerId] = useState<string | null>(initialData.viewer_id);
  useSupabaseAuthSync(getBrowserSupabaseClient(), {
    includeInitialSessionEvent: true,
    waitForVisibleOnAuthStateChange: false,
    onAuthStateChange: ({ session }) => {
      const nextId = session?.user.id ?? null;
      setViewerId(nextId);
      if (nextId && nextId !== initialData.viewer_id) router.refresh();
    },
  });

  if (!viewerId || viewerId !== initialData.viewer_id) {
    return (
      <DashboardPageShell>
        <DashboardAccessState title={t("accountChanged")} description={t("signIn")} kind="permission" />
      </DashboardPageShell>
    );
  }

  return <TeamsWorkspace key={`${viewerId}-${initialData.is_admin}`} initialData={initialData} />;
}

function TeamsWorkspace({ initialData }: { initialData: TeamBoard }) {
  const t = useTranslations("Teams.ui");
  const handover = useSearchParams().get("handover");
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialData.is_admin && handover
      ? (initialData.teams.find((row) => row.leader_id === handover)?.id ?? null)
      : null,
  );
  const [tab, setTab] = useState<Tab>("directory");
  const [query, setQuery] = useState("");
  const [memberId, setMemberId] = useState<string | null>(null);

  function selectTab(next: Tab) {
    setTab(next);
    setQuery("");
  }

  function selectTeam(id: string | null) {
    setSelectedId(id);
    selectTab("directory");
    window.scrollTo({ top: 0 });
  }

  const view = useTeamBoard(initialData, (action, result) => {
    if (action.action === "create" && result.team_id) selectTeam(result.team_id);
    else if (action.action === "dissolve") selectTeam(null);
    else if (action.action === "request") selectTab("requests");
    else setQuery("");
  });
  const { board, busy, dates, editor, edit } = view;
  const admin = board.is_admin;
  const team = admin
    ? board.teams.find((row) => row.id === selectedId)
    : board.teams.find((row) => row.leader_id === board.viewer_id);
  const unassigned = admin ? board.people.filter((person) => !person.team_id) : [];
  const members = team ? board.people.filter((person) => person.team_id === team.id) : unassigned;
  const person = members.find((row) => row.user_id === memberId && row.stats);
  const requests = team
    ? board.requests.filter((row) => row.from_team_id === team.id || row.to_team_id === team.id)
    : board.requests;
  const pending = requests.filter((row) => row.status === "pending").length;

  if (view.readError) {
    return (
      <DashboardPageShell>
        <DashboardAccessState
          title={t("cannotLoad")}
          kind={busy ? "loading" : "error"}
          description={view.readError}
          onAction={() => void view.refresh()}
          actionLabel={t("retry")}
        />
      </DashboardPageShell>
    );
  }

  const tabs: DashboardSegmentedTabOption<Tab>[] = [
    {
      key: "directory",
      label: t(team ? "members" : "teams"),
      badge: team ? members.length : board.teams.length,
      icon: <UsersRound className="size-4" />,
    },
  ];
  if (admin && !team) {
    tabs.push({
      key: "unassigned",
      label: t("unassigned"),
      badge: unassigned.length,
      icon: <UserRound className="size-4" />,
    });
  }
  tabs.push(
    {
      key: "requests",
      label: t("requests"),
      badge: pending || undefined,
      icon: <ClipboardList className="size-4" />,
    },
    { key: "history", label: t("history"), icon: <History className="size-4" /> },
  );
  const performance = tab === "directory" || tab === "unassigned";
  const searchHint = performance
    ? team || tab === "unassigned"
      ? "searchPeople"
      : "searchTeams"
    : "searchHistory";

  return (
    <DashboardPageShell
      feedback={view.feedback}
      header={
        <DashboardSectionHeader
          presentation="work"
          title={t("title")}
          actions={
            <>
              {admin && team && (
                <Button
                  data-testid="team-back"
                  size="compact"
                  variant="outline"
                  onClick={() => selectTeam(null)}
                >
                  <ArrowLeft />
                  {t("back")}
                </Button>
              )}
              <Button
                loading={busy && !editor}
                onClick={() => void view.refresh()}
                size="compact"
                variant="outline"
              >
                <RefreshCw />
                {t("refresh")}
              </Button>
              {admin && !team && (
                <Button
                  data-testid="team-create"
                  disabled={busy}
                  onClick={() => edit({ kind: "create" })}
                  size="compact"
                >
                  <Plus />
                  {t("create")}
                </Button>
              )}
            </>
          }
        />
      }
    >
      {!admin && !team ? (
        <div data-testid="team-unassigned">
          <EmptyState icon={<UsersRound />} title={t("waiting")} description={t("waitingHint")} />
        </div>
      ) : (
        <>
          {team && <TeamHeader board={board} team={team} edit={edit} busy={busy} />}
          <DashboardSegmentedTabs<Tab> value={tab} options={tabs} onChange={selectTab} />
          {performance && admin && !team && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm leading-6 text-content-muted">
              <span>{t("createHint")}</span>
              <Link className={buttonVariants({ variant: "link", size: "compact" })} href="/admin/accounts">
                {t("accounts")}
                <ArrowUpRight />
              </Link>
            </div>
          )}
          <TeamFilters
            key={`${team?.id}-${tab}-${dates.start}-${dates.end}`}
            dates={performance ? dates : undefined}
            query={query}
            hint={t(searchHint)}
            onQuery={setQuery}
            busy={busy}
            onDates={view.refresh}
          />
          {performance && admin && !team && board.unassigned_orders > 0 && (
            <FeedbackNotice density="compact" tone="info">
              {t("unassignedOrders", { count: board.unassigned_orders })}
            </FeedbackNotice>
          )}
          {tab === "directory" && !team && (
            <TeamDirectory board={board} query={query} onSelect={selectTeam} />
          )}
          {performance && (team || tab === "unassigned") && (
            <>
              {!!members.length && <TeamSummary people={members} />}
              <TeamPeople
                board={board}
                people={members}
                team={team}
                query={query}
                onEdit={edit}
                onDetail={setMemberId}
              />
            </>
          )}
          {tab === "requests" && <TeamRequests admin={admin} requests={requests} query={query} />}
          {tab === "history" && <TeamEvents board={board} teamId={team?.id} query={query} />}
        </>
      )}
      {editor && (
        <TeamEditorDialog
          board={board}
          editor={editor}
          busy={busy}
          error={view.error}
          onClose={() => edit(null)}
          onSubmit={view.submit}
        />
      )}
      {person && (
        <MemberDialog person={person} start={dates.start} end={dates.end} onClose={() => setMemberId(null)} />
      )}
    </DashboardPageShell>
  );
}

function TeamHeader({
  board,
  team,
  edit,
  busy,
}: {
  board: TeamBoard;
  team: Team;
  edit: (editor: TeamEditor) => void;
  busy: boolean;
}) {
  const t = useTranslations("Teams.ui");
  const lead = board.people.find((person) => person.user_id === team.leader_id);
  return (
    <DashboardSectionPanel>
      <DashboardListHeader
        className="sm:items-start"
        eyebrow={
          <span className="[overflow-wrap:anywhere]">{t("lead", { name: lead?.name ?? t("unknown") })}</span>
        }
        title={<span className="[overflow-wrap:anywhere]">{team.name}</span>}
        description={
          team.description && (
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{team.description}</span>
          )
        }
        actions={
          <>
            <Button
              data-testid="team-add"
              disabled={busy}
              onClick={() => edit({ kind: "add", team })}
              size="compact"
            >
              <Plus />
              {t(board.is_admin ? "add" : "requestAdd")}
            </Button>
            <Button
              data-testid="team-edit"
              disabled={busy}
              onClick={() => edit({ kind: "edit", team })}
              size="compact"
              variant="outline"
            >
              {t("edit")}
            </Button>
            {board.is_admin && (
              <>
                <Button
                  data-testid="team-handover"
                  disabled={busy}
                  size="compact"
                  variant="outline"
                  onClick={() => edit({ kind: "handover", team })}
                >
                  {t("handover")}
                </Button>
                <Button
                  data-testid="team-dissolve"
                  disabled={busy}
                  size="compact"
                  variant="danger"
                  onClick={() => edit({ kind: "dissolve", team })}
                >
                  {t("dissolve")}
                </Button>
              </>
            )}
          </>
        }
      />
    </DashboardSectionPanel>
  );
}
