import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DashboardFormField, DashboardFormTextarea } from "../dashboard-form-dialog";
import { TeamCandidatePicker } from "./team-candidate-picker";
import { TeamDialogFrame, type EditorProps, type TeamDraft } from "./team-dialog-frame";

export function TeamMoveDialog({ board, editor, ...props }: EditorProps) {
  const t = useTranslations("Teams.ui");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const teams = new Map(board.destinations.map((team) => [team.id, team.name]));
  function teamName(id: string | null) {
    return id ? (teams.get(id) ?? t("archived")) : t("unassigned");
  }

  // 从团队添加时选人，从名单调出时选团队。两个方向都把原归属交给服务端校验。
  const incoming = editor.kind === "add";
  const removing = editor.kind === "remove";
  // 同一人同一路径的重复申请需要排除，其他目标仍可提交给管理员比较。
  const pending = board.is_admin ? [] : board.requests.filter((request) => request.status === "pending");
  const pendingMembers = new Set(
    pending
      .filter((request) => incoming && request.to_team_id === editor.team.id)
      .map((request) => request.member_id),
  );
  const eligible = incoming
    ? board.people.filter(
        (person) =>
          person.status === "active" &&
          person.role === "salesman" &&
          person.team_id !== editor.team.id &&
          (board.is_admin || !pendingMembers.has(person.user_id)),
      )
    : [];
  const person = incoming
    ? eligible.find((option) => option.user_id === selectedId)
    : "person" in editor
      ? editor.person
      : undefined;
  const from = person?.team_id ?? null;
  const to = incoming ? editor.team.id : removing ? null : selectedId;
  const pendingTargets = new Set(
    pending
      .filter((request) => request.member_id === person?.user_id && request.from_team_id === from)
      .map((request) => request.to_team_id),
  );
  const options = incoming
    ? eligible.map((option) => ({
        id: option.user_id,
        name: option.name,
        description: [teamName(option.team_id), option.email].filter(Boolean).join(" · "),
      }))
    : board.destinations.filter((team) => team.id !== from && !pendingTargets.has(team.id));

  const draft: TeamDraft | null =
    person && (removing || to) && to !== from && !pendingTargets.has(to)
      ? {
          action: board.is_admin ? "move" : "request",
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
      danger={removing && board.is_admin}
      title={t(incoming ? "add" : removing ? "remove" : editor.kind === "assign" ? "assign" : "transfer")}
      submit={board.is_admin ? t(action) : t("request")}
    >
      <p>{t(board.is_admin ? "directMove" : "approvalRequired")}</p>
      {incoming ? (
        <p className="font-semibold text-content-strong">{t("incomingTeam", { team: editor.team.name })}</p>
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
      <p>{t("movesWithPerson")}</p>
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
