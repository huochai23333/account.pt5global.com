import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { usableLeadEmail } from "../lib/sales-lead-email.ts";
import { createSalesLeadCustomerDraft } from "../components/dashboard/sales-leads/sales-lead-customer-draft.ts";
import { followUpMinutes, isFollowUpAllowed } from "../components/dashboard/sales-leads/sales-leads-display.ts";
import {
  classifyFollowups,
  queueRows,
  matchPendingReplies,
  pendingForAssignment,
  briefRate,
} from "../lib/sales-lead-followup.ts";

// 只测列表 RPC 的请求与回执，不启动服务端会话或连接数据库。
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./current-session-context") {
      return next("data:text/javascript,export const getCurrentSessionContext = undefined", context);
    }
    return next(["./sales-staff-roles", "./sales-lead-daily-limits"].includes(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { fetchSalesLeadPage } = await import("../lib/sales-leads.ts");
hook.deregister();

function leadPageClient(items = []) {
  const requests = [];
  return {
    requests,
    rpc(name, args) {
      assert.equal(name, "get_sales_lead_page");
      requests.push(args);
      return { data: { items, totalCount: items.length, offset: args.p_offset } };
    },
  };
}

const mine = { viewerId: "owner", board: "mine", canManage: false };
test("列表展示实时上限，0 表示暂停，配置缺失或损坏时不猜测默认值", async () => {
  const read = (dailyLimits) => fetchSalesLeadPage({ rpc: () => ({ data: { dailyLimits } }) }, mine);
  const live = { discord: 0, legacy: 13, partner: 2 };
  assert.deepEqual((await read(live)).dailyLimits, live);
  for (const bad of [null, undefined, {}, { ...live, discord: -1 }, { ...live, legacy: 1.5 }, { ...live, partner: "2" }]) {
    assert.equal((await read(bad)).dailyLimits, null);
  }
});

const pendingLead = {
  status: "claimed", current_assignee_user_id: "owner", contacts_visible: true,
  expires_at: "2099-12-31T16:00:00Z", has_sent_email: false, contact_count: 3,
};

test("combine the pending email filter with source, stage, assignee, search and pagination", async () => {
  const client = leadPageClient([{ ...pendingLead, source_kind: "legacy", customer_stage: "询盘客户" }]);
  const page = await fetchSalesLeadPage(client, {
    viewerId: "admin", board: "all_claimed", canManage: true, sourceKind: "legacy",
    customerStage: "询盘客户", assigneeUserId: "owner", search: " test ", offset: 20, pendingEmailOnly: true,
  });
  assert.deepEqual(client.requests, [{
    p_source_kind: "legacy", p_customer_stage: "询盘客户", p_board: "all_claimed",
    p_search: "test", p_assignee_user_id: "owner", p_limit: 20, p_offset: 20, p_pending_email_only: true,
  }]);
  assert.equal(page.items[0].has_sent_email, false);
});

test("email filter never leaks to other boards or replaces the server's result order", async () => {
  const client = leadPageClient();
  for (const board of ["hall", "converted", "pending"]) {
    await fetchSalesLeadPage(client, { ...mine, board, canManage: true, pendingEmailOnly: true, assigneeUserId: "x" });
  }
  await fetchSalesLeadPage(client, mine);
  for (const args of client.requests) {
    assert.equal("p_pending_email_only" in args, false);
    assert.equal(args.p_assignee_user_id, null);
  }
  const items = [{ ...pendingLead, has_sent_email: true }, pendingLead];
  assert.deepEqual((await fetchSalesLeadPage(leadPageClient(items), mine)).items, items);
});

test("unconfirmed results and rows outside the account or filter cannot be presented as pending", async () => {
  for (const has_sent_email of [undefined, "false", true]) {
    const client = leadPageClient([{ ...pendingLead, has_sent_email }]);
    await assert.rejects(fetchSalesLeadPage(client, { ...mine, pendingEmailOnly: true }), /sales_lead_email_status_invalid/);
  }
  const client = leadPageClient([pendingLead]);
  await assert.rejects(fetchSalesLeadPage(client, { ...mine, board: "all_claimed" }), /sales_lead_board_not_allowed/);
  assert.equal(client.requests.length, 0);
  await assert.rejects(fetchSalesLeadPage(client, { ...mine, viewerId: "other" }), /sales_lead_read_not_allowed/);
  await assert.rejects(fetchSalesLeadPage(client, {
    ...mine, board: "all_claimed", canManage: true, assigneeUserId: "other",
  }), /sales_lead_read_not_allowed/);
});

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
    " A@EXAMPLE.TEST ",
    "a@example.test",
    "a@x.org,b@y.org",
    "a@b@c.example",
    null,
    "B@example.test",
  ];
  const matches = matchPendingReplies(
    addresses.map((email) => ({ ...base, email })),
    (value) => value,
  );
  assert.deepEqual([...matches.keys()], ["b@example.test"]);
  assert.equal(pendingForAssignment(base, "2026-12-15T14:59:59Z"), false);
  assert.equal(pendingForAssignment({ ...base, last: asOf }, asOf), false);
  assert.equal(pendingForAssignment({ ...base, last: asOf }, "2026-12-15T15:01:00Z"), true);
});
test("scraped files, sample addresses and monitoring keys cannot become customer contacts or reply matches", () => {
  const key = "a1".repeat(16);
  const invalid = [
    null, undefined, " ", "logo@2x.PNG", "hero@2x.jpg", "icon@4x-1-1.png", "picture@640x-80.jpg",
    "logo@2x-8-1629196371-768x768.png", "icon@2x-32x32.png", "photo@2x.webp", "style@11.css",
    "sales@EXAMPLE.COM", "sales@uk.example.net", "me@example.org", "test@48g9-.bybgnptut",
    key + "@o429123.ingest.us.sentry.io", key + "@o370643.ingest.sentry.io",
    key + "@relay-pdx.sentry.insops.net", key + "@sentry.io", "user@x..com", "user@-x.com",
    "user@x.test?bcc=attacker", "users@x.test,other@y.test", "https://example.com",
    "Joblink@maine.gov", "labor.vjl@vermont.gov", "DERSHelpDesk@azdes.gov",
  ];
  const labels = { email: "Email", phone: "Phone" };
  for (const email of invalid) {
    assert.equal(usableLeadEmail(email), null, email);
    const item = { email, phone: "+1 555", contacts_visible: true };
    assert.equal(createSalesLeadCustomerDraft(item, labels).contactDetails, "Phone: +1 555");
    assert.equal(item.email, email);
  }
  const addresses = ["Team+info@vendor.test", "support@sentry.io", "contact@ca.gov", "logo@2x.png.org", "info@notexample.com"];
  for (const email of addresses) {
    assert.equal(usableLeadEmail("  " + email + " "), email);
    assert.equal(createSalesLeadCustomerDraft({ email, contacts_visible: true }, labels).contactDetails, "Email: " + email);
  }
  const replies = matchPendingReplies([...invalid, ...addresses].map((email) => ({ ...base, email })), (email) => email);
  assert.deepEqual([...replies.keys()], addresses.map((email) => email.toLowerCase()));
});
test("claim period conversion displays zero and missing denominators distinctly", () => {
  assert.equal(briefRate(1, 3), "33.3%");
  assert.equal(briefRate(0, 3), "0.0%");
  assert.equal(briefRate(0, 0), "—");
});

test("a customer draft requires explicit contact access and keeps legacy accounts out of attribution", () => {
  const labels = { source: "Lead hall", sourceKind: "Existing customers", public_contact: "Account", email: "Email" };
  const lead = {
    source_kind: "legacy", primary_source_lead_id: "LEGACY-001", name: "Customer",
    public_contact: "private-account", email: "team@vendor.test", source_url: "https://source.test/private-account",
  };
  for (const contacts_visible of [false, undefined, null]) {
    const hidden = createSalesLeadCustomerDraft({ ...lead, contacts_visible }, labels);
    assert.equal(hidden.contactDetails, "");
    assert.equal(hidden.uniqueName, "");
    assert.equal(hidden.source, "Lead hall · Existing customers · LEGACY-001");
  }
  const draft = createSalesLeadCustomerDraft({ ...lead, contacts_visible: true }, labels);
  assert.equal(draft.contactDetails, "Email: team@vendor.test\nAccount: private-account");
  assert.equal(draft.source, "Lead hall · Existing customers · LEGACY-001");
  assert.equal(draft.notes, "");
  const empty = createSalesLeadCustomerDraft({
    ...lead, source_url: null, email: null, public_contact: null, contacts_visible: true,
  }, labels);
  assert.equal(empty.contactDetails, "");
  assert.equal(empty.source, draft.source);
});

test("a Discord entry belongs in contacts and the directory of origin belongs in attribution", () => {
  const lead = {
    contacts_visible: true, source_kind: "discord", primary_source_lead_id: "DISCORD-001",
    community_url: "https://discord.gg/example", source_url: "https://directory.test/example",
  };
  const labels = { source: "线索大厅", sourceKind: "Discord 社群", community_url: "Discord 邀请链接" };
  const draft = createSalesLeadCustomerDraft(lead, labels);
  assert.equal(draft.contactDetails, "Discord 邀请链接: https://discord.gg/example");
  assert.equal(draft.source, "线索大厅 · Discord 社群 · DISCORD-001\nhttps://directory.test/example");
});
