import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { changeTeam, loadTeamBoard, teamErrorKey } from "@/lib/wholesale-team-client";
import type { TeamAction, TeamBoard, TeamResult } from "@/lib/wholesale-teams";
import type { DashboardActionFeedback } from "../dashboard-page-shell";
import type { TeamDraft, TeamEditor } from "./team-dialog-frame";
import type { TeamDates } from "./team-display";

// 写入响应之后重新读取当前权限下的状态，再确认目标。若期间已被其他管理员修改，提示核对。
export function matchesTeamChange(board: TeamBoard, action: TeamAction, result: TeamResult) {
  const teamId = "team_id" in action ? action.team_id : result.team_id;
  const team = board.teams.find((row) => row.id === teamId);
  const person = (id: string) => board.people.find((row) => row.user_id === id);
  switch (action.action) {
    case "create":
      return (
        team?.leader_id === action.leader_id &&
        team.name === action.name &&
        team.description === action.description &&
        person(action.leader_id)?.team_id === team.id
      );
    case "edit":
      return team?.name === action.name && team.description === action.description;
    case "dissolve":
      return (
        !team &&
        !board.people.some((row) => row.team_id === action.team_id) &&
        person(action.leader_id)?.role === "salesman"
      );
    case "handover": {
      const previous = person(action.leader_id);
      const next = person(action.successor_id);
      return (
        team?.leader_id === action.successor_id &&
        next?.role === "manager" &&
        next.team_id === action.team_id &&
        (action.suspend
          ? !previous || (previous.status === "suspended" && previous.team_id === null)
          : previous?.role === "salesman" && previous.team_id === action.team_id)
      );
    }
    case "move": {
      const member = person(action.member_id);
      // 已停用的员工移出后不再列入可分配人员。
      return member ? member.team_id === action.to_team_id : action.to_team_id === null;
    }
    case "request":
      return board.requests.some(
        (row) =>
          row.id === result.id &&
          row.requested_by === board.viewer_id &&
          row.member_id === action.member_id &&
          row.from_team_id === action.from_team_id &&
          row.to_team_id === action.to_team_id,
      );
    default:
      return false;
  }
}

export function useTeamBoard(
  initialData: TeamBoard,
  initialDates: TeamDates,
  onChange: (action: TeamAction, result: TeamResult) => void,
) {
  const t = useTranslations("Teams.ui");
  const errors = useTranslations("Teams.errors");
  const [board, setBoard] = useState(initialData);
  const [dates, setDates] = useState(initialDates);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<TeamEditor | null>(null);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [feedback, setFeedback] = useState<DashboardActionFeedback>(null);
  const locked = useRef(false);
  const refreshAfterEdit = useRef(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);

  async function load(range: TeamDates) {
    const next = await loadTeamBoard(range.start, range.end);
    if (next.viewer_id !== initialData.viewer_id) throw new Error("team_forbidden");
    setBoard(next);
    setDates(range);
    setReadError("");
    return next;
  }

  async function refresh(range = dates, silent = false) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    if (!silent) setFeedback(null);
    try {
      await load(range);
    } catch (err) {
      setReadError(errors(teamErrorKey(err)));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  // 换组或卸任可能发生在另一个窗口。切回时重新核对名单与权限，读取失败即隐藏旧业绩。
  const onFocus = useEffectEvent(() => {
    // 编辑中保留原始版本与草稿。取消后补读一次，成功提交则复用写后的回查。
    if (editor) {
      refreshAfterEdit.current = true;
      return;
    }
    void refresh(dates, true);
  });
  useEffect(() => {
    const handleFocus = () => onFocus();
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, []);

  function edit(next: TeamEditor | null) {
    if (locked.current) return;
    setEditor(next);
    setError("");
    setFeedback(null);
    if (!next && refreshAfterEdit.current) {
      refreshAfterEdit.current = false;
      void refresh(dates, true);
    }
  }

  async function submit(draft: TeamDraft) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      // 超时和断线时沿用原请求号，以免重复发起同一申请。调整目标或内容才使用新号。
      const key = JSON.stringify(draft);
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const action = { ...draft, request_id: attempt.current.id };
      const result = await changeTeam(action);
      attempt.current = null;
      refreshAfterEdit.current = false;
      setEditor(null);
      try {
        const next = await load(dates);
        const matches = matchesTeamChange(next, action, result);
        if (matches) onChange(action, result);
        const message = !matches
          ? t("changedAgain")
          : action.action === "request"
            ? t("submitted")
            : t("saved");
        setFeedback({
          message: result.sync_pending ? t("syncPending", { message }) : message,
          tone: !matches || result.sync_pending ? "info" : "success",
        });
      } catch (err) {
        // 写入已返回，查询失败时只重试读取，避免用户重复执行交接或解散。
        setReadError(t("readbackFailed", { message: errors(teamErrorKey(err)) }));
      }
    } catch (err) {
      const code = teamErrorKey(err);
      if (code === "team_forbidden") {
        refreshAfterEdit.current = false;
        setEditor(null);
        setReadError(errors(code));
      } else {
        setError(errors(code));
      }
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  return { board, busy, dates, edit, editor, error, feedback, readError, refresh, submit };
}
