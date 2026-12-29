import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DashboardFormField, DashboardFormTextarea } from "../dashboard-form-dialog";
import { TeamCandidatePicker } from "./team-candidate-picker";
import { TeamDialogFrame, type EditorProps, type TeamDraft } from "./team-dialog-frame";
import { getTeamReferences } from "./team-display";

export function TeamMoveDialog({ board, editor, ...props }: EditorProps) {
  const t = useTranslations("Teams.ui");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const teams = new Map(board.destinations.map((team) => [team.id, team.name]));
  const references = getTeamReferences(board.destinations);
  function teamName(id: string | null) {
    if (!id) return t("unassigned");
    return [teams.get(id) ?? t("archived"), references.get(id)].filter(Boolean).join(" · ");
  }

  // 从团队添加时选人，从名单调出时选团队。两个方向都把原归属交给服务端校验。
  const incoming = editor.kind === "add";
  const removing = editor.kind === "remove";
  const eligible = incoming
    ? board.people.filter(
        (person) =>
          person.status === "active" &&
          person.role === "salesman" &&
          person.team_id !== editor.team.id &&
          (person.team_id === null || teams.has(person.team_id)),
      )
    : [];
  const person = incoming
    ? eligible.find((option) => option.user_id === selectedId)
    : "person" in editor
      ? editor.person
      : undefined;
  const from = person?.team_id ?? null;
  const to = incoming ? editor.team.id : removing ? null : selectedId;
  const options = incoming
    ? eligible.map((option) => ({
        id: option.user_id,
        name: option.name,
        description: [t("currentTeam", { team: teamName(option.team_id) }), option.email]
          .filter(Boolean)
          .join(" · "),
      }))
    : board.destinations
        .filter((team) => team.id !== from)
        .map((team) => ({ ...team, description: references.get(team.id) }));

  // 组长从本组调出或往本组调入，不能代替两个无关团队调整名单。
  const canMove =
    board.is_admin ||
    board.teams.some((team) => team.leader_id === board.viewer_id && (team.id === from || team.id === to));
  const draft: TeamDraft | null =
    person?.role === "salesman" && canMove && (removing || (to && teams.has(to))) && to !== from
      ? {
          action: "move",
          member_id: person.user_id,
          from_team_id: from,
          to_team_id: to,
          reason: reason.trim(),
        }
      : null;
  const action = removing ? "remove" : from ? "transfer" : "assign";
  return (
    <TeamDialogFrame
      {...props}
      draft={draft}
      danger={removing}
      title={t(incoming ? "add" : removing ? "remove" : editor.kind === "assign" ? "assign" : "transfer")}
      submit={t(action)}
    >
      <p>{t("directMove")}</p>
      {incoming ? (
        <p className="font-semibold text-content-strong">{t("incomingTeam", { team: teamName(editor.team.id) })}</p>
      ) : (
        <p className="font-semibold text-content-strong">{person?.name}</p>
      )}
      {!removing && (
        <TeamCandidatePicker
          disabled={props.busy}
          empty={t(incoming ? "noCandidates" : "noTargets")}
          label={t(incoming ? "choosePerson" : "chooseTarget")}
          options={options}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      )}
      {draft && (
        <p className="flex min-w-0 flex-wrap items-center gap-2 rounded-control-default bg-surface-inset p-3 font-semibold text-content-strong">
          <span>{teamName(from)}</span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-primary" />
          <span>{teamName(to)}</span>
        </p>
      )}
      <p>{t("movesWithPerson", { action: draft ? action : "other" })}</p>
      <DashboardFormField label={t("reason")}>
        <DashboardFormTextarea
          data-testid="team-reason"
          disabled={props.busy}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          value={reason}
        />
      </DashboardFormField>
    </TeamDialogFrame>
  );
}
