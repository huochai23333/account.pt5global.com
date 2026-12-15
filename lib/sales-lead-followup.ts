export type LeadWork = {
  id: string;
  name: string;
  owner: string;
  person: string;
  assignment: string;
  claimed: string;
  first: string | null;
  last: string | null;
  next: string | null;
  expires: string;
  manualReply: boolean;
};
export type LeadCohort = {
  month: string;
  owner: string;
  person: string;
  claims: number;
  contacted: number;
  timely: number;
  hours: number | null;
  converted: number;
};
export type FollowupSource = {
  asOf: string;
  active: (LeadWork & { email: string | null })[];
  cohorts: LeadCohort[];
};
export type FollowupBoard = {
  asOf: string;
  active: (LeadWork & { mailReply: boolean })[];
  cohorts: LeadCohort[];
  mailUnavailable: boolean;
  mailStale: boolean;
};
export const queueNames = ["today", "late", "expiring", "reply"] as const;
export type QueueName = (typeof queueNames)[number];

const hour = 3600000;
export function classifyFollowups(board: FollowupBoard) {
  const now = Date.parse(board.asOf);
  // Shanghai has a fixed UTC+8 offset for all supported claim dates.
  const dayStart = Math.floor((now + 8 * hour) / (24 * hour)) * 24 * hour - 8 * hour;
  return board.active
    .filter((row) => Date.parse(row.expires) > now)
    .map((row) => {
      const next = row.next ? Date.parse(row.next) : Infinity;
      const firstDue = Date.parse(row.claimed) + 48 * hour;
      const late = !row.first && firstDue <= now;
      const reply = row.manualReply || row.mailReply;
      const expiring = Date.parse(row.expires) <= now + 72 * hour;
      const today =
        next < dayStart + 24 * hour ||
        late ||
        reply ||
        (!row.first && firstDue < dayStart + 24 * hour) ||
        Date.parse(row.expires) < dayStart + 24 * hour;
      return { ...row, firstDue, overdue: next < now, flags: { today, late, expiring, reply } };
    });
}
export function queueRows(rows: ReturnType<typeof classifyFollowups>, key: QueueName) {
  const rank = (row: (typeof rows)[number]) =>
    key === "expiring"
      ? Date.parse(row.expires)
      : key === "late"
        ? row.firstDue
        : Math.min(
            row.next ? Date.parse(row.next) : Infinity,
            row.first ? Infinity : row.firstDue,
            Date.parse(row.expires),
          );
  return rows
    .filter((r) => r.flags[key])
    .sort(
      (a, b) =>
        (key === "today" ? Number(b.flags.reply) - Number(a.flags.reply) : 0) ||
        rank(a) - rank(b) ||
        a.id.localeCompare(b.id),
    );
}
export function briefRate(count: number, total: number) {
  return total > 0 ? ((count * 100) / total).toFixed(1) + "%" : "—";
}
export function matchPendingReplies(
  rows: FollowupSource["active"],
  hash: (address: string) => string,
) {
  const unique = new Map<string, LeadWork | null>();
  for (const row of rows) {
    const address = row.email?.trim().toLowerCase();
    if (!address || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(address) || /[,;<>]/.test(address)) continue;
    const key = hash(address);
    unique.set(key, unique.has(key) ? null : row);
  }
  return new Map([...unique].filter((pair): pair is [string, LeadWork] => pair[1] !== null));
}
export function pendingForAssignment(row: LeadWork, lastInbound: string) {
  return (
    Date.parse(lastInbound) >= Date.parse(row.claimed) &&
    (!row.last || Date.parse(lastInbound) > Date.parse(row.last))
  );
}
