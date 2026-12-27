import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compileFunction } from "node:vm";
import { NextResponse } from "next/server.js";
import MailComposer from "nodemailer/lib/mail-composer/index.js";
import sanitizeHtml from "sanitize-html";
import ts from "typescript";

import * as identifiers from "../../lib/mail/mail-agent-identifiers.ts";
import * as attachments from "../../lib/mail/mail-attachment-policy.ts";
import * as rejection from "../../lib/mail/mail-confirmed-rejection.ts";
import * as security from "../../lib/mail/mail-security.ts";
import * as signature from "../../lib/mail/mail-signature.ts";
import * as requestBody from "../../lib/server-request-body.ts";

// 运行真实设置、发件路由、入队和构建 MIME 代码，不加载工作进程、Gmail 适配器或真实数据库。
function compile(name, directory = "lib/mail") {
  const file = new URL("../../" + directory + "/" + name + ".ts", import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const run = compileFunction(outputText, ["exports", "require"], { filename: file.pathname });
  return (dependencies) => {
    const exports = {};
    run(exports, (path) => {
      assert.ok(Object.hasOwn(dependencies, path), "未隔离的依赖 " + path);
      return dependencies[path];
    });
    return exports;
  };
}

const threadAccess = compile("mail-thread-access");
const provisioning = compile("mail-agent-provisioning");
const profileService = compile("mail-agent-profile-service");
const outbound = compile("mail-outbound-service");
const content = compile("mail-outbound-content");
const shared = compile("_shared", "app/api/mail");
const route = compile("outbound/route", "app/api/mail");
const sender = { userId: "alice", role: "salesman", status: "active", displayName: "Alice" };
const colleague = { userId: "bob", role: "manager", status: "active", displayName: "Bob" };
const admin = { userId: "admin", role: "administrator", status: "active", displayName: "Admin" };
const senders = [sender, colleague, admin];
const message = {
  to: ["recipient@fixture.invalid"], cc: [], bcc: [], attachmentIds: [],
  subject: "Local message", textBody: "Body", htmlBody: "", idempotencyKey: "local-test",
};

// 仿真本轮用到的查询条件和字段投影，漏查版本、密文或用户编号时不能靠夹具补齐。
function database(tables) {
  return {
    from(table) {
      assert.ok(Object.hasOwn(tables, table), "未声明的数据表 " + table);
      let rows = tables[table];
      let fields;
      let patch;
      const read = () => rows.map((row) => {
        if (patch) Object.assign(row, patch);
        return Object.fromEntries(fields.map((key) => [key, row[key]]));
      });
      const query = {
        select(columns) { fields = columns.split(",").map((key) => key.trim()); return query; },
        eq(key, value) { rows = rows.filter((row) => row[key] === value); return query; },
        is(key, value) { return query.eq(key, value); },
        neq(key, value) { rows = rows.filter((row) => row[key] !== value); return query; },
        in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return query; },
        order() { return query; },
        limit(size) { rows = rows.slice(0, size); return query; },
        update(data) {
          assert.equal(table, "mail_agent_profiles");
          patch = data;
          return query;
        },
        insert(data) {
          assert.equal(table, "mail_outbound_jobs");
          const job = { ...data, id: randomUUID(), status: "pending", created_at: "2026-12-07T09:00:00Z" };
          tables[table].push(job);
          rows = [job];
          return query;
        },
        async maybeSingle() {
          assert.ok(rows.length <= 1, "查询没有限定唯一行 " + table);
          return { data: read()[0] ?? null, error: null };
        },
        single() { assert.equal(rows.length, 1); return query.maybeSingle(); },
        then(resolve, reject) { return Promise.resolve({ data: read(), error: null }).then(resolve, reject); },
      };
      return query;
    },
  };
}

function fixture(stored = "", locale = "zh") {
  const contentKey = randomBytes(32).toString("hex");
  const encrypt = (text) => security.encryptMailValue(text, contentKey);
  const decrypt = (value) => security.decryptMailValue(value, contentKey);
  const profiles = senders.map(({ userId, displayName }) => ({
    user_id: userId, version: 7, enabled: true, alias_local_part: userId, ref_prefix: userId.toUpperCase(),
    sender_display_name_enc: encrypt(displayName),
    signature_html_enc: encrypt(userId === sender.userId ? stored : displayName + " signature"),
  }));
  const jobs = [];
  const db = database({
    mail_agent_profiles: profiles,
    mail_outbound_jobs: jobs,
    mail_feishu_bindings: [],
    mail_shared_mailboxes: [{ id: "box", status: "active", email_enc: encrypt("shared@fixture.invalid") }],
    mail_threads: [{
      id: "reply", assigned_user_id: sender.userId, intake_status: "active", deleted_at: null,
      version: 5, subject_enc: encrypt("Existing thread"), ref_code: "OLD-REF", provider_thread_id: "local-thread",
    }],
    mail_messages: [{
      thread_id: "reply",
      raw_headers_enc: encrypt(JSON.stringify({ "message-id": "<prior@fixture.invalid>" })),
    }],
  });
  const deps = {
    "server-only": {},
    "next-intl/server": { getLocale: async () => locale },
    "nodemailer/lib/mail-composer/index.js": MailComposer,
    "sanitize-html": sanitizeHtml,
    "@/lib/supabase-admin-server": { getSupabaseServiceRoleClient: () => db },
    "./mail-identity": { requireMailAdministrator: (who) => assert.equal(who.role, "administrator") },
    "./mail-agent-directory": { listActiveMailSenders: async () => senders },
    "./mail-agent-identifiers": identifiers,
    "./mail-attachment-policy": attachments,
    "./mail-confirmed-rejection": rejection,
    "./mail-env": { getMailEnv: () => ({ contentKey }) },
    "./mail-security": security,
    "./mail-signature": signature,
    "./mail-storage": { downloadEncryptedObject: () => assert.fail("不应下载附件") },
  };
  deps["./mail-thread-access"] = threadAccess(deps);
  deps["./mail-agent-provisioning"] = provisioning(deps);
  const settings = profileService(deps);
  const service = outbound(deps);
  const { loadContext, buildMime } = content(deps);
  const scheduled = [];
  const api = {
    "next/server": { NextResponse, after: (task) => scheduled.push(task) },
    "@/lib/mail/mail-identity": { requireMailIdentity: async () => sender },
    "@/lib/mail/mail-confirmed-rejection": rejection,
    "@/lib/mail/mail-outbound-service": service,
    "@/lib/mail/mail-outbound-worker": { processOutboundJobBatch: () => assert.fail("不应执行发件任务") },
    "@/lib/server-request-body": requestBody,
  };
  const { POST } = route({ ...api, "../_shared": shared(api) });
  const post = (changes) => POST(new Request("http://localhost/api/mail/outbound", {
    method: "POST", body: JSON.stringify({ ...message, ...changes }),
  }));
  async function queue(changes = {}, who = sender) {
    const input = { ...message, ...changes };
    const result = await service.createOutboundMessage(who, input);
    const job = jobs.find((entry) => entry.id === result.jobId);
    assert.equal(job.actor_user_id, who.userId);
    return { result, job, payload: JSON.parse(decrypt(job.payload_enc)) };
  }
  async function save(text) {
    const current = await settings.getMailAgentProfile(sender);
    await settings.updateMailAgentProfile(sender, { ...current, signatureHtml: text });
    return settings.getMailAgentProfile(sender);
  }
  return {
    ...settings, jobs, profiles, queue, save, post, scheduled, encrypt,
    saved: () => decrypt(profiles[0].signature_html_enc),
    render: async ({ job, payload }) => buildMime(job, payload, await loadContext(job)),
  };
}

test("新建和回复拒绝旧客户端的抄送，明确提示刷新，不创建或调度任务", async () => {
  for (const locale of ["zh", "en"]) {
    const f = fixture("", locale);
    for (const threadId of [undefined, "reply"]) {
      for (const cc of [["copy@fixture.invalid"], [" "], "copy@fixture.invalid", null, { length: 0 }]) {
        const response = await f.post({ threadId, cc });
        assert.equal(response.status, 422);
        const body = await response.json();
        assert.equal(body.code, "confirmed_rejection");
        assert.match(body.error, locale === "en" ? /Cc.*Refresh/ : /抄送.*刷新/);
      }
    }
    assert.equal(f.jobs.length, 0);
    assert.equal(f.scheduled.length, 0);
  }
});

test("省略或传空抄送数组均可正常入队，保留主送和密送，邮件无抄送头", async () => {
  for (const threadId of [undefined, "reply"]) {
    for (const cc of [undefined, []]) {
      const f = fixture();
      const response = await f.post({ threadId, cc, bcc: [" Hidden@fixture.invalid "] });
      assert.equal(response.status, 202);
      const receipt = await response.json();
      assert.equal(receipt.created, true);
      const retry = await f.queue({ threadId, cc });
      assert.equal(retry.result.jobId, receipt.jobId);
      assert.deepEqual(retry.payload.to, message.to);
      assert.deepEqual(retry.payload.cc, []);
      assert.deepEqual(retry.payload.bcc, ["hidden@fixture.invalid"]);
      assert.doesNotMatch((await f.render(retry)).raw, /^cc:/im);
      assert.equal(f.jobs.length, 1);
      assert.equal(f.scheduled.length, 1);
    }
  }
});

test("带抄送的旧任务重试只返回原编号，历史密文和 MIME 中的抄送保留", async () => {
  const f = fixture();
  const prior = { ...message, cc: ["copy@fixture.invalid"] };
  const encrypted = f.encrypt(JSON.stringify(prior));
  f.jobs.push({
    id: "legacy-job", mailbox_id: "box", actor_user_id: sender.userId, status: "sent",
    idempotency_key: prior.idempotencyKey, payload_enc: encrypted, created_at: "2026-12-02T00:00:00Z",
  });
  const response = await f.post(prior);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { jobId: "legacy-job", status: "sent", created: false });
  assert.equal(f.jobs.length, 1);
  assert.equal(f.jobs[0].payload_enc, encrypted);
  assert.equal(f.scheduled.length, 0);
  assert.match((await f.render(await f.queue(prior))).raw, /^cc: copy@fixture\.invalid\r?$/im);
  await assert.rejects(f.queue(prior, colleague), rejection.MailConfirmedRejection);
});

// 检查实际编译的 multipart/alternative，不只比较将要写入归档的两个字符串。
function readPart(raw, kind) {
  const boundary = raw.match(/boundary="([^"]+)"/i)?.[1];
  assert.ok(boundary);
  const parts = raw.split("--" + boundary).filter((part) => part.includes("Content-Type: text/" + kind));
  assert.equal(parts.length, 1);
  const part = parts[0].trim();
  const start = part.indexOf("\r\n\r\n");
  assert.ok(start > 0);
  const headers = part.slice(0, start);
  const body = part.slice(start + 4);
  if (/Content-Transfer-Encoding: base64/i.test(headers)) return Buffer.from(body, "base64").toString();
  if (!/Content-Transfer-Encoding: quoted-printable/i.test(headers)) return body;
  const bytes = body.replace(/=\r?\n/g, "").replace(/=([\da-f]{2})/gi,
    (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
  return Buffer.from(bytes, "latin1").toString();
}

function assertParts(mime) {
  assert.equal(readPart(mime.raw, "plain").replaceAll("\r\n", "\n"), mime.text);
  assert.equal(readPart(mime.raw, "html").replaceAll("\r\n", "\n"), mime.html);
  for (const body of [mime.text, mime.html]) {
    assert.equal(body.split("Ref: " + mime.refCode).length, 2);
  }
}

const text = "LineOne <Sales> & Co.\n\n客户经理\nHangzhou";

test("回车和空行写入加密个人资料，本人及管理员读回相同的纯文本", async () => {
  const f = fixture();
  const result = await f.save(text.replaceAll("\n", "\r\n"));
  assert.equal(result.version, 8);
  assert.equal(result.signatureHtml, text);
  assert.doesNotMatch(f.profiles[0].signature_html_enc, /LineOne/);
  assert.equal(f.saved(), signature.storeMailSignature(text));
  assert.equal(signature.readMailSignature(f.saved()).text, text);
  const { agents } = await f.listMailAgents(admin);
  assert.equal(agents.find((row) => row.memberId === sender.userId).signatureHtml, text);
  assert.equal(agents.find((row) => row.memberId === colleague.userId).signatureHtml, "Bob signature");
});

test("设置版本冲突或签名格式错误不会改掉已保存的签名", async () => {
  const f = fixture();
  const stale = await f.getMailAgentProfile(sender);
  const current = await f.save("Current\nSignature");
  const previous = structuredClone(f.profiles);
  await assert.rejects(f.updateMailAgentProfile(sender, { ...stale, signatureHtml: "Stale" }), /已被其他人修改/);
  await assert.rejects(f.updateMailAgentProfile(sender, { ...current, signatureHtml: null }), /签名格式/);
  assert.deepEqual(f.profiles, previous);
});

for (const reply of [false, true]) {
  test((reply ? "回复" : "新建") + "使用入队时的本人签名，两个 MIME 正文各含一份签名和 Ref", async () => {
    const f = fixture();
    const profile = await f.save(text);
    const queued = await f.queue({
      signatureVersion: profile.version,
      signatureSnapshot: "Client override", signatureHtml: "Client override",
      ...(reply ? { threadId: "reply", htmlBody: "<strong>Body</strong>" } : {}),
    });
    assert.equal(queued.payload.signatureSnapshot, f.saved());
    assert.equal(queued.payload.textBody, message.textBody);
    assert.doesNotMatch(queued.job.payload_enc, /LineOne|signatureSnapshot/);
    await f.save("Later signature");
    const mime = await f.render(queued);
    assertParts(mime);
    for (const body of [mime.text, mime.html]) {
      assert.equal(body.split("LineOne").length, 2);
      assert.ok(body.includes("Body") && body.indexOf("Body") < body.indexOf("LineOne"));
      assert.ok(body.indexOf("Hangzhou") < body.indexOf("Ref: "));
      assert.doesNotMatch(body, /Client override|Later signature|Bob signature/);
    }
    assert.ok(mime.text.includes(text));
    assert.match(mime.html.replace(/<br\s*\/?>\s*/gi, "\n"), /LineOne &lt;Sales&gt; &amp; Co\.\n\n客户经理\nHangzhou/);
    if (reply) {
      assert.match(mime.raw, /In-Reply-To: <prior@fixture.invalid>/i);
      assert.equal(mime.subject, "Existing thread");
      assert.equal(mime.refCode, "OLD-REF");
      assert.match(mime.html, /<strong>Body<\/strong>/);
    } else {
      assert.doesNotMatch(mime.raw, /In-Reply-To:/i);
      assert.equal(mime.subject, message.subject);
    }
  });
}

test("清空签名后入队的邮件不会继承后来保存的签名或客户端伪造值", async () => {
  const f = fixture("Original signature");
  const profile = await f.save("");
  assert.equal(profile.signatureHtml, "");
  const queued = await f.queue({ signatureVersion: profile.version, signatureSnapshot: "Client override" });
  assert.equal(queued.payload.signatureSnapshot, f.saved());
  await f.save("Later signature");
  const mime = await f.render(queued);
  assertParts(mime);
  assert.doesNotMatch(mime.text + mime.html, /signature|Client override/);
  assert.equal(mime.text, "Body\n\nRef: " + mime.refCode);
  assert.match(mime.html, /<hr><p>Ref: /);
});

test("历史 HTML 读取展示换行，修改其他资料保留原密文，邮件只保留安全格式", async () => {
  const legacy = '<b>Alice</b><br><a href="https://fixture.invalid/">Sales &amp; Support</a><script>unsafe()</script>';
  const f = fixture(legacy);
  const encrypted = f.profiles[0].signature_html_enc;
  const profile = await f.getMailAgentProfile(sender);
  assert.equal(profile.signatureHtml, "Alice\nSales & Support");
  await f.updateMailAgentProfile(sender, { ...profile, senderDisplayName: "Alice Lee" });
  assert.equal(f.profiles[0].signature_html_enc, encrypted);
  assert.equal(f.saved(), legacy);
  const queued = await f.queue();
  assert.equal(queued.payload.signatureSnapshot, legacy);
  const mime = await f.render(queued);
  assertParts(mime);
  assert.match(mime.html, /<b>Alice<\/b>/);
  assert.ok(mime.html.includes('href="https://fixture.invalid/"'));
  assert.doesNotMatch(mime.html + mime.text, /script|unsafe/);
  assert.ok(mime.text.includes(profile.signatureHtml));
  assert.equal((await f.save("Alice\nNew team")).signatureHtml, "Alice\nNew team");
  assert.notEqual(f.saved(), legacy);
});

test("旧任务没有签名快照时回退到当前发件人资料", async () => {
  const f = fixture("Original signature");
  const { job } = await f.queue();
  await f.save("New fallback\nSecond line");
  const mime = await f.render({ job, payload: message });
  assertParts(mime);
  assert.match(mime.text, /New fallback\nSecond line/);
  assert.doesNotMatch(mime.html, /Original signature/);
});

test("签名版本不匹配时拒绝新任务，原任务重试仍返回原编号与快照", async () => {
  const f = fixture("First signature");
  const first = await f.queue({ signatureVersion: 7 });
  await f.save("New signature");
  for (const signatureVersion of [7, 9, "8", 8.5, null]) {
    await assert.rejects(f.queue({ idempotencyKey: "new", signatureVersion }), rejection.MailConfirmedRejection);
  }
  const retry = await f.queue({ signatureVersion: 7 });
  assert.equal(retry.result.created, false);
  assert.equal(retry.result.jobId, first.result.jobId);
  assert.equal(retry.payload.signatureSnapshot, "First signature");
  assert.equal(f.jobs.length, 1);
});

test("相同发送标识按账号隔离，不能读取或修改同事签名，也不能回复他人的会话", async () => {
  const f = fixture("Alice signature");
  const other = await f.getMailAgentProfile(colleague);
  await assert.rejects(f.getMailAgentProfile(sender, colleague.userId), /只能查看自己的/);
  await assert.rejects(f.updateMailAgentProfile(sender, { ...other, signatureHtml: "Override" }), /只能修改自己的/);
  await assert.rejects(f.queue({ threadId: "reply" }, colleague), /会话/);
  const first = await f.queue({ userId: colleague.userId, signatureSnapshot: "Bob signature" });
  const second = await f.queue({ userId: sender.userId, signatureSnapshot: "Alice signature" }, colleague);
  assert.notEqual(first.job.id, second.job.id);
  assert.equal(first.payload.signatureSnapshot, "Alice signature");
  assert.equal(second.payload.signatureSnapshot, "Bob signature");
  const left = await f.render(first);
  const right = await f.render(second);
  assertParts(left);
  assertParts(right);
  assert.match(left.text, /Alice signature/);
  assert.match(right.text, /Bob signature/);
  assert.doesNotMatch(left.text + left.html, /Bob signature/);
  assert.doesNotMatch(right.text + right.html, /Alice signature/);
});
