import test from "node:test";
import assert from "node:assert/strict";
import { followUpMinutes, isFollowUpAllowed } from "../components/dashboard/sales-leads/sales-leads-display.ts";
import {
  classifyFollowups,
  queueRows,
  matchPendingReplies,
  pendingForAssignment,
  briefRate,
} from "../lib/sales-lead-followup.ts";

const asOf = "2026-12-15T15:00:00Z";
test("follow-up minutes exclude exact boundaries and cross Shanghai midnight", () => {
  const now = Date.parse("2026-12-15T15:59:05Z");
  const end = "2026-12-16T03:30:00Z";
  assert.deepEqual(followUpMinutes(now, end), { min: "2026-12-16T00:00", max: "2026-12-16T11:29" });
  assert.equal(followUpMinutes(now, "2026-12-16T03:30:01Z").max, "2026-12-16T11:30");
  assert.equal(isFollowUpAllowed(end, now, end), false);
  assert.equal(isFollowUpAllowed("2026-12-16T11:29:00+08:00", now, end), true);
  assert.equal(isFollowUpAllowed("2026-12-16T11:29:00+08:00", Date.parse("2026-12-16T03:29Z"), end), false);
  assert.equal(isFollowUpAllowed("2026-12-16T11:29:00+08:00", now, null), false);
});
const base = {
  id: "lead",
  claimed: asOf,
  expires: "2027-01-14T15:00:00Z",
  first: null,
  last: null,
  next: null,
  manualReply: false,
  mailReply: false,
};
const rows = (...items) =>
  classifyFollowups({ asOf, active: items.map((item) => ({ ...base, ...item })) });

test("Shanghai midnight is tomorrow and overdue work stays visible", () => {
  const items = rows(
    { next: "2026-12-15T16:00:00Z" },
    { next: "2026-12-15T15:59:59Z" },
    { next: "2026-12-14T05:00:00Z" },
    { claimed: "2026-12-13T15:30:00Z" },
  );
  assert.deepEqual(
    items.map((x) => x.flags.today),
    [false, true, true, true],
  );
  assert.deepEqual(
    items.map((x) => x.overdue),
    [false, false, true, false],
  );
  assert.equal(queueRows(items, "today").length, 3);
});
test("48h and 72h boundaries include exact matches, expired claims are removed", () => {
  const claimed = "2026-12-13T15:00:00Z";
  const items = rows(
    { claimed, expires: "2026-12-18T15:00:00Z" },
    { claimed, first: asOf, expires: "2026-12-18T15:00:01Z" },
    { expires: asOf },
  );
  assert.equal(items.length, 2);
  assert.deepEqual(
    items.map((x) => [x.flags.late, x.flags.expiring]),
    [
      [true, true],
      [false, false],
    ],
  );
});
test("manual and mailbox flags count once per claim and replies are prioritised", () => {
  const items = rows(
    { id: "late", claimed: "2026-12-11T10:00:00Z" },
    { id: "manual", manualReply: true },
    { id: "mail", mailReply: true, manualReply: true },
  );
  assert.equal(queueRows(items, "reply").length, 2);
  assert.equal(queueRows(items, "today").at(-1).id, "late");
});
test("skip ambiguous mail and ignore messages before a claim or already handled", () => {
  const addresses = [
    " A@EXAMPLE.ORG ",
    "a@example.org",
    "a@x.org,b@y.org",
    "a@b@c.example",
    null,
    "B@example.org",
  ];
  const matches = matchPendingReplies(
    addresses.map((email) => ({ ...base, email })),
    (value) => value,
  );
  assert.deepEqual([...matches.keys()], ["b@example.org"]);
  assert.equal(pendingForAssignment(base, "2026-12-15T14:59:59Z"), false);
  assert.equal(pendingForAssignment({ ...base, last: asOf }, asOf), false);
  assert.equal(pendingForAssignment({ ...base, last: asOf }, "2026-12-15T15:01:00Z"), true);
});
test("claim period conversion displays zero and missing denominators distinctly", () => {
  assert.equal(briefRate(1, 3), "33.3%");
  assert.equal(briefRate(0, 3), "0.0%");
  assert.equal(briefRate(0, 0), "—");
});
