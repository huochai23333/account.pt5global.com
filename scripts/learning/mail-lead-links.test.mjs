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
const approved = { action: "approve", items: [item] };
const receipt = { ok: true, applied: 1, skipped: 0 };

function fixture({ role = "administrator", userId = actor, status = "active", data = receipt, error = null } = {}) {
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
          return { data, error };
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
    selectedAssignmentId: null, sentAt: "2026-12-24T02:03:04Z",
    addressesEnc: security.encryptMailValue(JSON.stringify(["other@fixture.invalid", recipient]), env.contentKey),
    subjectEnc: security.encryptMailValue("测试邮件", env.contentKey),
    emailHash: security.createBlindIndex(recipient, env.emailHashSecret),
    candidates: [],
  };
}

test("管理员关联列表使用本次登录身份，只返回当前收件地址和可展示字段", async () => {
  const statuses = ["ignored", "duplicate"];
  const f = fixture({ data: statuses.map((status, index) => mailRow(status, String(index + 1), false)) });
  const result = await f.get();
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control"), /no-store/);
  assert.deepEqual(f.calls, [{ name: "list_mail_lead_links_v2", args: { p_actor: actor } }]);
  const { items } = await result.json();
  assert.deepEqual(items.map((entry) => entry.status), statuses);
  for (const entry of items) {
    assert.equal(entry.recipient, recipient);
    assert.equal(entry.subject, "测试邮件");
    assert.doesNotMatch(JSON.stringify(entry), /other@|addressesEnc|subjectEnc|emailHash/);
  }
});

test("业务员和组长只收到本人可见发件，先过滤他人、忽略和重复项再解密", async () => {
  const data = [
    mailRow("unmatched", "1", true),
    mailRow("pending", "2", true),
    { status: "unmatched", isOwn: false },
    { status: "ignored", isOwn: true },
    { status: "duplicate", isOwn: true },
  ];
  for (const role of ["manager", "salesman"]) {
    const f = fixture({ role, data });
    const response = await f.get();
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).items.map((entry) => entry.receiptId), ["1", "2"]);
    assert.deepEqual(f.calls, [{ name: "list_mail_lead_links_v2", args: { p_actor: actor } }]);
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
  for (const auth of [{ userId: null }, { status: "suspended" }, { role: "promoter" }]) {
    const f = fixture(auth);
    assert.equal((await f.get()).status, 401);
    assert.equal((await f.post("{")).status, 401);
    assert.deepEqual(f.calls, []);
  }
});

test("业务员和组长均不能通过批量接口执行管理员操作", async () => {
  for (const role of ["salesman", "manager"]) {
    const f = fixture({ role });
    for (const action of ["approve", "reject", "ignore", "restore"]) {
      const assignmentId = ["approve", "reject"].includes(action) ? item.assignmentId : null;
      const result = await f.post({ action, items: [{ ...item, assignmentId }], role: "administrator" });
      assert.equal(result.status, 403);
    }
    assert.deepEqual(f.calls, []);
  }
});

test("管理员四种批量操作各调用一次，保留大整数编号并传回实际处理与跳过数量", async () => {
  for (const action of ["approve", "reject", "ignore", "restore"]) {
    const assignmentId = ["approve", "reject"].includes(action) ? item.assignmentId : null;
    const items = [{ ...item, assignmentId }, { receiptId: "2", revision: "0", assignmentId }];
    const data = { ok: true, applied: 1, skipped: 1 };
    const f = fixture({ data });
    const result = await f.post({
      action, p_actor: "ignored-client-identity",
      items: items.map((entry) => ({ ...entry, action: "ignore", userId: "ignored-client-identity" })),
    });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), data);
    assert.deepEqual(f.calls, [{
      name: "review_mail_lead_links_batch",
      args: { p_actor: actor, p_action: action, p_items: items },
    }]);
  }
});

test("允许 1 至 100 条，按实际字节拦截超过 16 KiB 的 JSON", async () => {
  const items = Array.from({ length: 100 }, (_, index) => ({ ...item, receiptId: String(index + 1) }));
  for (const group of [[item], items]) {
    const f = fixture({ data: { ok: true, applied: 0, skipped: group.length } });
    const result = await f.post({ ...approved, items: group });
    assert.equal(result.status, 200);
    assert.equal(f.calls[0].args.p_items.length, group.length);
  }
  const f = fixture();
  assert.equal((await f.post({ ...approved, items: [...items, item] })).status, 400);
  assert.equal((await f.post(JSON.stringify(approved).padEnd(16385))).status, 413);
  assert.deepEqual(f.calls, []);
});

test("批量操作遇到重复编号、格式错误或认领参数不符时整批拒绝", async () => {
  const f = fixture();
  for (const body of [
    null, "{", [], {}, { ...approved, items: [] }, { ...approved, items: null }, { ...approved, ...item },
    { ...approved, items: [null] }, { ...approved, items: [item, { ...item, revision: "0" }] },
    { ...approved, action: "submit" }, { ...approved, action: "unknown" },
    { ...approved, action: "ignore" }, { ...approved, action: "restore" },
    { action: "ignore", items: [{ receiptId: "2", revision: "0" }] },
    { action: "reject", items: [{ ...item, assignmentId: null }] },
    ...[
      { receiptId: "0" }, { receiptId: "01" }, { receiptId: 1 }, { receiptId: "9223372036854775808" },
      { revision: -1 }, { revision: "-1" }, { revision: "9223372036854775808" },
      { assignmentId: null }, { assignmentId: "missing" },
    ].map((change) => ({ ...approved, items: [{ ...item, ...change }] })),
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
    const result = await f.post(approved);
    assert.equal(result.ok, false, JSON.stringify(data));
    assert.notEqual((await result.json()).ok, true);
    assert.equal(f.calls.length, 1);
  }
});

test("数据库拒绝授权时，即使带有成功回执也必须拒绝", async () => {
  const f = fixture({ error: { code: "42501" } });
  assert.equal((await f.post(approved)).status, 403);
  assert.equal(f.calls.length, 1);
});

test("保留单条提交、批准和驳回的权限、参数与回执", async () => {
  for (const role of ["salesman", "manager", "administrator"]) {
    for (const action of ["submit", "approve", "reject"]) {
      const f = fixture({ role, data: { ok: true, revision: "42" } });
      const result = await f.post({ action, ...item });
      const allowed = action === "submit" ? role !== "administrator" : role === "administrator";
      if (!allowed) {
        assert.equal(result.status, 403);
        assert.deepEqual(f.calls, []);
        continue;
      }
      assert.equal(result.status, 200);
      assert.deepEqual(await result.json(), { ok: true });
      assert.deepEqual(f.calls, [{
        name: "review_mail_lead_link",
        args: {
          p_actor: actor, p_recipient: item.receiptId, p_revision: item.revision,
          p_assignment: item.assignmentId, p_action: action,
        },
      }]);
    }
  }
  const stale = fixture({ error: { message: "mail_link_stale" } });
  const response = await stale.post({ action: "approve", ...item });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "mail_link_stale");
});
