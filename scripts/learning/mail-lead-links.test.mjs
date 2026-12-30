import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compileFunction } from "node:vm";
import { redirect } from "next/navigation.js";
import { NextResponse } from "next/server.js";
import ts from "typescript";

import * as links from "../../lib/mail/lead-link-types.ts";
import * as rejection from "../../lib/mail/mail-confirmed-rejection.ts";
import * as security from "../../lib/mail/mail-security.ts";
import * as leadEmail from "../../lib/sales-lead-email.ts";
import * as roles from "../../lib/sales-staff-roles.ts";
import * as requestBody from "../../lib/server-request-body.ts";

// 只替换会话、资料、数据库和配置。实际路由、身份检查和 JSON 大小限制一起执行。
function compile(filename) {
  const source = readFileSync(new URL("../../" + filename, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const run = compileFunction(outputText, ["exports", "require"], { filename });
  return (dependencies) => {
    const exports = {};
    run(exports, (name) => {
      assert.ok(Object.hasOwn(dependencies, name), "未声明的路由依赖 " + name);
      return dependencies[name];
    });
    return exports;
  };
}

const identity = compile("lib/mail/mail-identity.ts");
const shared = compile("app/api/mail/_shared.ts");
const route = compile("app/api/mail/lead-links/route.ts");
const env = { contentKey: randomBytes(32).toString("hex"), emailHashSecret: randomBytes(32).toString("hex") };
const actor = "8cf70ddb-7266-43af-bfee-84d47321b175";
const item = {
  receiptId: "9223372036854775807",
  revision: "9007199254740993",
  assignmentId: "7286935f-e4ca-4fb5-aa6c-77660e27f195",
};
const link = { action: "link", ...item };
const batchItem = { ...item, assignmentId: null };
const ignore = { action: "ignore", items: [batchItem] };
const receipt = { ok: true, applied: 1, skipped: 0 };

function fixture({ role = "salesman", userId = actor, status = "active", data = receipt, error = null, rpc } = {}) {
  const calls = [];
  const profile = {
    select: () => profile,
    eq: () => profile,
    maybeSingle: async () => ({ data: { name: "本地测试" }, error: null }),
  };
  const dependencies = {
    "next/server": { NextResponse },
    "next/navigation": { redirect },
    "@/lib/server-auth": {
      getServerAuthContext: async () => ({ role, userId, status }),
      redirectToWorkspaceAccessLimited: () => redirect("/denied"),
    },
    "@/lib/workspace-config": {},
    "@/lib/supabase-server": { getServerSupabaseClient: () => ({ from: () => profile }) },
    "@/lib/supabase-admin-server": {
      getSupabaseServiceRoleClient: () => ({
        async rpc(name, args) {
          calls.push({ name, args });
          return rpc ? rpc(name, args) : { data, error };
        },
      }),
    },
    "@/lib/mail/mail-env": { getMailEnv: () => env },
    "@/lib/mail/mail-security": security,
    "@/lib/mail/mail-confirmed-rejection": rejection,
    "@/lib/mail/lead-link-types": links,
    "@/lib/sales-lead-email": leadEmail,
    "@/lib/sales-staff-roles": roles,
    "@/lib/server-request-body": requestBody,
  };
  dependencies["@/lib/mail/mail-identity"] = identity(dependencies);
  dependencies["../_shared"] = shared(dependencies);
  const { GET, POST } = route(dependencies);
  const post = (body) => POST(new Request("http://localhost/api/mail/lead-links", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
  return { calls, get: GET, post };
}

const recipient = "test@fixture.invalid";
function mailRow(status, receiptId, isOwn) {
  return {
    receiptId, status, isOwn, revision: item.revision, recipientKind: "bcc", sender: "业务员", refCode: null,
    selectedAssignmentId: item.assignmentId, sentAt: "2026-12-24T02:03:04Z",
    addressesEnc: security.encryptMailValue(JSON.stringify(["other@fixture.invalid", recipient]), env.contentKey),
    subjectEnc: security.encryptMailValue("测试邮件", env.contentKey),
    emailHash: security.createBlindIndex(recipient, env.emailHashSecret),
    candidates: [{
      assignmentId: item.assignmentId, name: "测试线索", email: "invalid-email",
      claimedAt: "2026-12-24T01:03:04Z", endedAt: null,
    }],
  };
}

test("业务员和组长只收到本人四类发件，先排除他人和旧审核状态再解密", async () => {
  const statuses = ["unmatched", "ambiguous", "ignored", "duplicate"];
  const data = [
    ...statuses.map((status, index) => mailRow(status, String(index + 1), true)),
    ...statuses.map((status) => ({ status, isOwn: false })),
    ...[null, "true", "false", 1].map((isOwn) => ({ status: "unmatched", isOwn })),
    ...["pending", "rejected", "matched", "unknown"].map((status) => ({ status, isOwn: true })),
  ];
  for (const role of ["manager", "salesman"]) {
    const f = fixture({ role, data });
    const response = await f.get();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(f.calls, [{ name: "list_mail_lead_links_v2", args: { p_actor: actor } }]);
    const { items } = await response.json();
    assert.deepEqual(items.map((entry) => entry.status), statuses);
    for (const entry of items) {
      assert.equal(entry.recipient, recipient);
      assert.equal(entry.subject, "测试邮件");
      if (entry.status === "ignored" || entry.status === "duplicate") {
        assert.deepEqual(entry.candidates, []);
      } else {
        assert.equal(entry.candidates[0].assignmentId, item.assignmentId);
        assert.equal(entry.candidates[0].email, null);
      }
      assert.doesNotMatch(JSON.stringify(entry), /other@|addressesEnc|subjectEnc|emailHash|selectedAssignmentId/);
    }
  }
});

test("列表回执缺失或收件记录无法核对时拒绝返回内容", async () => {
  const row = mailRow("ignored", "1", true);
  for (const data of [null, {}, [{ ...row, emailHash: "missing" }]]) {
    const response = await fixture({ data }).get();
    assert.equal(response.ok, false);
    assert.doesNotMatch(await response.text(), /fixture\.invalid|测试邮件|addressesEnc|emailHash/);
  }
});

test("会话失效、停用或非邮件岗位在读取请求体和访问服务端 RPC 前被拦截", async () => {
  for (const auth of [{ userId: null }, { status: "suspended" }, { role: "promoter" }, { role: "recruiter" }]) {
    const f = fixture(auth);
    assert.equal((await f.get()).status, 401);
    assert.equal((await f.post("{")).status, 401);
    assert.deepEqual(f.calls, []);
  }
});

test("管理员不能读取或处理个人发件，也不能在请求中改写岗位或本人身份", async () => {
  const f = fixture({ role: "administrator" });
  assert.equal((await f.get()).status, 403);
  for (const body of [link, ignore, { ...ignore, action: "restore" }, { ...link, action: "approve" }]) {
    const result = await f.post({ ...body, role: "salesman", isOwn: true, p_actor: "other" });
    assert.equal(result.status, 403);
  }
  assert.deepEqual(f.calls, []);
});

test("旧客户端的提交、审批和驳回操作一律拒绝，不能通过批量接口直接关联", async () => {
  for (const role of ["salesman", "manager"]) {
    const f = fixture({ role });
    for (const action of ["submit", "approve", "reject"]) {
      assert.equal((await f.post({ action, ...item })).status, 400);
      assert.equal((await f.post({ action, items: [item] })).status, 400);
      assert.equal((await f.post({ action, items: [batchItem] })).status, 400);
    }
    assert.equal((await f.post({ action: "link", items: [item] })).status, 400);
    assert.equal((await f.post({ action: "link", items: [batchItem] })).status, 400);
    assert.deepEqual(f.calls, []);
  }
});

test("批量忽略与恢复按当前身份各调用一次，保留大整数编号并传回处理与跳过数量", async () => {
  for (const role of ["salesman", "manager"]) {
    const items = [batchItem, { receiptId: "2", revision: "0", assignmentId: null }];
    const data = { ok: true, applied: 1, skipped: 1 };
    for (const action of ["ignore", "restore"]) {
      const f = fixture({ role, data });
      const result = await f.post({
        action, p_actor: "other",
        items: items.map((entry) => ({ ...entry, action: "approve", userId: "other" })),
      });
      assert.equal(result.status, 200);
      assert.deepEqual(await result.json(), data);
      assert.deepEqual(f.calls, [{
        name: "review_mail_lead_links_batch",
        args: { p_actor: actor, p_action: action, p_items: items },
      }]);
    }
  }
});

test("允许 1 至 100 条，按实际字节拦截超过 16 KiB 的 JSON", async () => {
  const items = Array.from({ length: 100 }, (_, index) => ({ ...batchItem, receiptId: String(index + 1) }));
  for (const group of [[batchItem], items]) {
    const f = fixture({ data: { ok: true, applied: 0, skipped: group.length } });
    const result = await f.post({ ...ignore, items: group });
    assert.equal(result.status, 200);
    assert.equal(f.calls[0].args.p_items.length, group.length);
  }
  const f = fixture();
  assert.equal((await f.post({ ...ignore, items: [...items, batchItem] })).status, 400);
  assert.equal((await f.post(JSON.stringify(ignore).padEnd(16385))).status, 413);
  assert.deepEqual(f.calls, []);
});

test("批量操作遇到重复编号、格式错误或认领参数不符时整批拒绝", async () => {
  const f = fixture();
  for (const body of [
    null, "{", [], {}, { ...ignore, items: [] }, { ...ignore, items: null }, { ...ignore, ...item },
    { ...ignore, items: [null] }, { ...ignore, items: [batchItem, { ...batchItem, revision: "0" }] },
    { ...ignore, action: "unknown" }, { action: "ignore", items: [item] }, { action: "restore", items: [item] },
    { action: "ignore", items: [{ receiptId: "2", revision: "0" }] },
    ...[
      { receiptId: "0" }, { receiptId: "01" }, { receiptId: 1 }, { receiptId: "9223372036854775808" },
      { revision: -1 }, { revision: "-1" }, { revision: "9223372036854775808" },
      { assignmentId: "missing" },
    ].map((change) => ({ ...ignore, items: [{ ...batchItem, ...change }] })),
  ]) {
    assert.equal((await f.post(body)).status, 400, JSON.stringify(body));
  }
  assert.deepEqual(f.calls, []);
});

test("回执缺失、计数无效或总数与请求不符时不能报告成功，也不自动重试", async () => {
  for (const data of [
    null, {}, { ok: true }, { ...receipt, ok: false }, { ...receipt, ok: "true" },
    { ...receipt, applied: "1" }, { ...receipt, skipped: null }, { ...receipt, skipped: 1 },
    { ...receipt, applied: 0 }, { ...receipt, applied: 2, skipped: -1 },
    { ...receipt, applied: 0.5, skipped: 0.5 },
  ]) {
    const f = fixture({ data });
    const result = await f.post(ignore);
    assert.equal(result.ok, false, JSON.stringify(data));
    assert.notEqual((await result.json()).ok, true);
    assert.equal(f.calls.length, 1);
  }
});

test("数据库拒绝授权时，即使带有成功回执也必须拒绝", async () => {
  const read = fixture({ data: [mailRow("unmatched", "1", true)], error: { code: "42501" } });
  const response = await read.get();
  assert.equal(response.status, 403);
  assert.doesNotMatch(await response.text(), /fixture\.invalid|测试邮件/);
  for (const body of [link, ignore]) {
    const f = fixture({ error: { code: "42501" } });
    const denied = await f.post(body);
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, "mail_link_denied");
    assert.equal(f.calls.length, 1);
  }
});

test("业务员和组长直接关联单条本人发件，忽略请求中的伪造身份和操作", async () => {
  for (const role of ["salesman", "manager"]) {
    const f = fixture({ role, data: { ok: true, revision: "42" } });
    const result = await f.post({ ...link, userId: "other", role: "administrator", p_actor: "other", p_action: "approve" });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { ok: true });
    assert.deepEqual(f.calls, [{
      name: "review_mail_lead_link",
      args: {
        p_actor: actor, p_recipient: item.receiptId, p_revision: item.revision,
        p_assignment: item.assignmentId, p_action: "link",
      },
    }]);
  }
});

test("单条关联缺少有效编号、版本、认领或混用批量操作时不能写入", async () => {
  const f = fixture();
  for (const invalid of [
    { receiptId: "0" }, { receiptId: 1 }, { revision: "01" }, { revision: 0 },
    { assignmentId: undefined }, { assignmentId: null }, { assignmentId: "missing" },
    { action: "restore" }, { action: "ignore" }, { items: [batchItem] },
  ]) {
    assert.equal((await f.post({ ...link, ...invalid })).status, 400);
  }
  assert.deepEqual(f.calls, []);
});

test("单条关联版本冲突或回执丢失时不会重复写入，重读取得最新版本", async () => {
  const latest = { ...mailRow("ignored", item.receiptId, true), revision: "9007199254740994" };
  for (const error of [{ message: "mail_link_stale" }, null]) {
    const f = fixture({
      rpc: (name) => name === "list_mail_lead_links_v2"
        ? { data: [latest], error: null }
        : { data: null, error },
    });
    const response = await f.post(link);
    assert.equal(response.ok, false);
    if (error) {
      assert.equal(response.status, 409);
      assert.equal((await response.json()).code, "mail_link_stale");
    }
    const { items } = await (await f.get()).json();
    assert.equal(items[0].revision, latest.revision);
    assert.equal(items[0].status, latest.status);
    assert.deepEqual(f.calls.map((call) => call.name), ["review_mail_lead_link", "list_mail_lead_links_v2"]);
  }
});
