import { useLocale } from "next-intl";
import { useMemo } from "react";
import type { TeamBoard, TeamPerson, TeamStats } from "@/lib/wholesale-teams";

export type TeamDates = { start: string; end: string };

export function teamSearch(query: string, ...fields: Array<string | null | undefined>) {
  const term = query.trim().toLowerCase();
  return !term || fields.some((field) => field?.toLowerCase().includes(term));
}

// 同名团队只能按 ID 操作。另列短编号供选组时核对，不拼入团队名称或历史快照。
export function getTeamReferences(teams: TeamBoard["destinations"]) {
  const counts = new Map<string, number>();
  for (const { name } of teams) counts.set(name, (counts.get(name) ?? 0) + 1);
  const references = new Map<string, string>();
  for (const { name, id } of teams) {
    if (counts.get(name) === 1) continue;
    const short = id.slice(0, 8);
    const ambiguous = teams.some((row) => row.name === name && row.id !== id && row.id.startsWith(short));
    references.set(id, `#${ambiguous ? id : short}`);
  }
  return references;
}

export function useTeamFormats() {
  const locale = useLocale();
  return useMemo(() => {
    const money = new Intl.NumberFormat(locale, { currency: "CNY", style: "currency" });
    const date = new Intl.DateTimeFormat(locale, {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    return {
      money: money.format,
      date: (value: string) => date.format(new Date(value)),
    };
  }, [locale]);
}

// 按当前成员汇总，不能把离队成员的历史订单继续计入原组，也不能把只用于选人的记录计入业绩。
export function summarizePeople(people: TeamPerson[]) {
  const sum: TeamStats = {
    leads: 0,
    late: 0,
    overdue: 0,
    expiring: 0,
    customers: 0,
    orders: 0,
    waiting_orders: 0,
    small_orders: 0,
    sales_rmb: 0,
    profit_rmb: 0,
    commission_rmb: 0,
    pending_rmb: 0,
    unsettled: 0,
  };
  for (const { stats } of people) {
    if (!stats) continue;
    for (const key of Object.keys(sum) as Array<keyof TeamStats>) {
      sum[key] += stats[key];
    }
  }
  return sum;
}

export function getTeamDirectory(board: TeamBoard) {
  const groups = new Map<string, TeamPerson[]>();
  for (const person of board.people) {
    if (!person.team_id) continue;
    const group = groups.get(person.team_id) ?? [];
    group.push(person);
    groups.set(person.team_id, group);
  }
  return board.teams.map((team) => {
    const members = groups.get(team.id) ?? [];
    const leader = members.find((person) => person.user_id === team.leader_id);
    return { team, members, leader, stats: summarizePeople(members) };
  });
}
