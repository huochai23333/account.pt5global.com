import { withRequestTimeout } from "./request-timeout";
import type { SalesLeadDetail } from "./sales-leads-types";
import {
  isTeamError,
  type TeamAction,
  type TeamBoard,
  type TeamMemberData,
  type TeamResult,
} from "./wholesale-teams";

export function teamErrorKey(error: unknown) {
  return error instanceof Error && isTeamError(error.message) ? error.message : "team_unavailable";
}

async function teamRequest<T>(params: Record<string, string | undefined>, action?: TeamAction): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const url = "/api/wholesale/teams" + (query.size ? "?" + query.toString() : "");
  const failure = action ? "team_unconfirmed" : "team_unavailable";
  try {
    const response = await withRequestTimeout(
      fetch(url, {
        cache: "no-store",
        ...(action
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(action),
            }
          : {}),
      }),
      { timeoutMs: action ? 60_000 : 30_000 },
    );
    const payload = await response.json();
    if (!response.ok || !payload) throw new Error(isTeamError(payload?.error) ? payload.error : failure);
    return payload as T;
  } catch (error) {
    if (error instanceof Error && isTeamError(error.message)) throw error;
    // 断线时无法推定数据库已回滚。界面保留相同请求号，允许核对或重试。
    throw new Error(failure);
  }
}

export function loadTeamBoard(start?: string, end?: string) {
  return teamRequest<TeamBoard>({ start, end });
}

export function loadTeamMember(member: string, start?: string, end?: string) {
  return teamRequest<TeamMemberData>({ member, start, end });
}

export function loadTeamLead(member: string, lead: string) {
  return teamRequest<SalesLeadDetail>({ member, lead });
}

export function changeTeam(input: TeamAction) {
  return teamRequest<TeamResult>({}, input);
}
