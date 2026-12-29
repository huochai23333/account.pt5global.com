import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { useState } from "react";
import { teamNameForLeader, type Team, type TeamPerson } from "@/lib/wholesale-teams";
import { ChoiceField } from "@/components/ui/form-controls";
import { DashboardFormField, DashboardFormTextarea } from "../dashboard-form-dialog";
import { TeamCandidatePicker } from "./team-candidate-picker";
import { TeamDialogFrame, type EditorProps, type TeamDraft } from "./team-dialog-frame";
import { TeamMoveDialog } from "./team-move-dialog";

export function TeamEditorDialog(props: EditorProps) {
  const { editor } = props;
  if (editor.kind === "create" || editor.kind === "edit") {
    return (
      <TeamProfileDialog
        {...props}
        team={editor.kind === "edit" ? editor.team : undefined}
        leader={editor.kind === "create" ? editor.leader : undefined}
      />
    );
  }
  if (editor.kind === "handover" || editor.kind === "dissolve") {
    return <TeamLeadershipDialog {...props} team={editor.team} dissolve={editor.kind === "dissolve"} />;
  }
  return <TeamMoveDialog {...props} />;
}

function TeamNamePreview({ name }: { name: string }) {
  const t = useTranslations("Teams.ui");
  return (
    <div aria-live="polite" className="rounded-control-default bg-surface-inset p-3">
      <p>{t("teamName")}</p>
      <p className="font-semibold text-content-strong" data-testid="team-name-preview">
        {name}
      </p>
    </div>
  );
}

function TeamProfileDialog({
  board,
  team,
  leader,
  ...props
}: EditorProps & { team?: Team; leader?: TeamPerson }) {
  const t = useTranslations("Teams.ui");
  const [description, setDescription] = useState(team?.description ?? "");
  const [leaderId, setLeaderId] = useState<string | null>(leader?.user_id ?? null);
  const leaders = board.people.filter(
    (person) => person.role === "manager" && person.status === "active" && !person.team_id,
  );
  const selected = leaders.find((person) => person.user_id === leaderId);
  const draft: TeamDraft | null = team
    ? { action: "edit", description: description.trim(), team_id: team.id, version: team.updated_at }
    : selected
      ? { action: "create", leader_id: selected.user_id, description: description.trim() }
      : null;
  return (
    <TeamDialogFrame
      {...props}
      draft={draft}
      title={t(team ? "edit" : "create")}
      submit={t(team ? "save" : "create")}
    >
      {team && <TeamNamePreview name={team.name} />}
      {!team && (
        <div className="flex flex-wrap items-center gap-x-2 text-sm leading-6 text-content-muted">
          <span>{t("createHint")}</span>
          {!props.busy && (
            <Link className={buttonVariants({ variant: "link", size: "compact" })} href="/admin/accounts">
              {t("accounts")}
              <ArrowUpRight />
            </Link>
          )}
        </div>
      )}
      {!team && (
        <TeamCandidatePicker
          disabled={props.busy}
          options={leaders.map((person) => ({
            id: person.user_id,
            name: person.name,
            description: person.email ?? undefined,
          }))}
          empty={t("noLeaders")}
          label={t("chooseLeader")}
          onSelect={setLeaderId}
          selectedId={leaderId}
        />
      )}
      {!team && selected && <TeamNamePreview name={teamNameForLeader(selected)} />}
      <DashboardFormField label={t("description")}>
        <DashboardFormTextarea
          data-testid="team-description"
          disabled={props.busy}
          maxLength={500}
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </DashboardFormField>
    </TeamDialogFrame>
  );
}

function TeamLeadershipDialog({
  board,
  team,
  dissolve,
  ...props
}: EditorProps & { team: Team; dissolve: boolean }) {
  const t = useTranslations("Teams.ui");
  const [successorId, setSuccessorId] = useState<string | null>(null);
  const [suspend, setSuspend] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const leader = board.people.find((person) => person.user_id === team.leader_id);
  const names = new Map(board.destinations.map((item) => [item.id, item.name]));
  // 交接可以从任意团队直接提拔业务员。新建团队才要求选择已经任命的业务组长。
  const options = board.people
    .filter((person) => person.role === "salesman" && person.status === "active")
    .map((person) => ({
      id: person.user_id,
      name: person.name,
      description: [person.team_id ? names.get(person.team_id) : t("unassigned"), person.email]
        .filter(Boolean)
        .join(" · "),
    }));
  const target = { team_id: team.id, leader_id: team.leader_id, version: team.updated_at };
  const successor = board.people.find((person) => person.user_id === successorId);
  const members = board.people.filter((person) => person.team_id === team.id);
  const pending = board.requests.filter(
    (row) =>
      row.status === "pending" &&
      (row.from_team_id === team.id ||
        row.to_team_id === team.id ||
        (!dissolve && row.member_id === successorId)),
  );
  const draft: TeamDraft | null = dissolve
    ? confirmed
      ? { action: "dissolve", ...target }
      : null
    : successor && options.some((item) => item.id === successor.user_id)
      ? {
          action: "handover",
          ...target,
          successor_id: successor.user_id,
          successor_team_id: successor.team_id,
          suspend,
        }
      : null;

  return (
    <TeamDialogFrame
      {...props}
      draft={draft}
      danger={dissolve || suspend}
      title={t(dissolve ? "dissolve" : "handover")}
      submit={t(dissolve ? "dissolve" : suspend ? "handoverAndSuspend" : "confirmHandover")}
    >
      <p className="font-semibold text-content-strong">
        {t("leadOf", { name: leader?.name ?? team.leader_id, team: team.name })}
      </p>
      {pending.length > 0 && (
        <div className="rounded-control-default bg-surface-inset p-3">
          <p className="font-semibold text-content-strong">{t("invalidates", { count: pending.length })}</p>
          <ul className="mt-1 max-h-32 overflow-y-auto">
            {pending.map((row) => (
              <li key={row.id}>
                {row.member_name} · {row.from_team_name ?? t("unassigned")} →{" "}
                {row.to_team_name ?? t("unassigned")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {dissolve ? (
        <>
          <p>{t("dissolveWarning")}</p>
          <div className="rounded-control-default bg-surface-inset p-3">
            <p className="font-semibold text-content-strong">
              {t("affectedMembers", { count: members.length })}
            </p>
            <ul className="mt-1 max-h-40 overflow-y-auto">
              {members.map((member) => (
                <li key={member.user_id}>{member.name}</li>
              ))}
            </ul>
          </div>
          <ChoiceField
            checked={confirmed}
            data-testid="team-confirm"
            disabled={props.busy}
            label={t("confirmDissolve", { team: team.name })}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
        </>
      ) : (
        <>
          <p>{t("handoverHint")}</p>
          <TeamCandidatePicker
            disabled={props.busy}
            empty={t("noSuccessors")}
            options={options}
            label={t("chooseSuccessor")}
            onSelect={setSuccessorId}
            selectedId={successorId}
          />
          {successor && <TeamNamePreview name={teamNameForLeader(successor)} />}
          <ChoiceField
            checked={suspend}
            data-testid="team-suspend"
            disabled={props.busy}
            label={t("suspend", { name: leader?.name ?? team.leader_id })}
            description={t(suspend ? "suspendHint" : "demoteHint")}
            onChange={(event) => setSuspend(event.target.checked)}
          />
        </>
      )}
    </TeamDialogFrame>
  );
}
