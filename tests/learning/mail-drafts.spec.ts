import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { APIResponse, BrowserContext, Page, Response } from "@playwright/test";

import type { MailDraftContent, MailDraftDetail } from "../../lib/mail/mail-draft-types";
import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { parseEnvironment } from "../../scripts/learning/doctor-checks.mjs";
import { executeLearningSql, loginLearningUser } from "../../scripts/learning/local-fixture-session.mjs";
import { expect, test } from "./fixtures";

const origin = "http://localhost:3000";
const endpoint = origin + "/api/mail/drafts";
const latestSave = new WeakMap<Page, Response>();
const { createBlindIndex, decryptMailValue, encryptMailValue } = createRequire(import.meta.url)("../../lib/mail/mail-security.ts") as typeof import("../../lib/mail/mail-security");
type DraftRow = { id: string; revision: number; thread_id: string | null; content_enc: string; send_key: string };

async function mailKeys() {
  const env = parseEnvironment(await readFile(".env.local", "utf8")) as Record<string, string | undefined>;
  const key = env.MAIL_CONTENT_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("本地邮件加密配置不可用。");
  return { key, hashSecret: env.MAIL_EMAIL_HASH_SECRET ?? "" };
}

function readDrafts(owner: string): DraftRow[] {
  return JSON.parse(executeLearningSql(`
    select coalesce(json_agg(d order by d.id),'[]') from public.mail_drafts d where owner_id='${owner}';`));
}

async function blockOutbound(...pages: (Page | BrowserContext)[]) {
  let attempts = 0;
  for (const session of pages) {
    await session.route("**/api/mail/outbound**", route => {
      attempts++;
      return route.abort("blockedbyclient");
    });
  }
  return () => attempts;
}

async function openMail(page: Page, locale: "zh" | "en", reload = false) {
  if (!reload) {
    // 停笔自动保存可能先于手动点击。编辑器清空时核对最近的真实回执，不要求额外写一版。
    page.on("response", response => {
      if (response.url() === endpoint && response.request().method() === "POST") latestSave.set(page, response);
    });
    for (const { DashboardShell: { announcements } } of [zh, en]) {
      const notice = page.getByRole("dialog", { name: announcements.newTitle, exact: true });
      await page.addLocatorHandler(notice, () =>
        notice.getByRole("button", { name: announcements.acknowledge, exact: true }).click());
    }
  }
  await page.context().addCookies([{ name: "bs-locale", value: locale, url: origin }]);
  await page.setViewportSize({ width: locale === "zh" ? 1440 : 390, height: 920 });
  // 等到客户端读取负责人目录，防止在页面还未绑定事件时点击草稿箱。
  await Promise.all([
    page.waitForResponse(r => r.url() === origin + "/api/mail/assignable-agents" && r.ok()),
    reload ? page.reload() : page.goto(origin + "/salesman/mail"),
  ]);
}

async function saveFromComposer(page: Page): Promise<MailDraftDetail> {
  await page.getByTestId("mail-save-draft").click();
  await expect(page.getByTestId("mail-composer").locator("textarea")).toHaveValue("");
  await expect(page.getByTestId("mail-drafts-tab")).toHaveAttribute("aria-pressed", "false");
  const response = latestSave.get(page);
  expect(response?.status()).toBe(200);
  return (await response!.json()).draft;
}

async function rejected(response: APIResponse, status: 404 | 409) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ code: status === 404 ? "draft_unavailable" : "draft_conflict" });
}

test("业务员的邮件草稿加密保存，仅本人可读写，旧版本不可覆盖或删除", async ({
  page, browser, learningStaff, learningUser,
}, info) => {
  test.setTimeout(120_000);
  const { key } = await mailKeys();
  const owner = learningStaff.id;
  const read = () => readDrafts(owner);
  const jobs = () => executeLearningSql(`select count(*) from public.mail_outbound_jobs
    where actor_user_id in ('${owner}','${learningUser.id}');`);
  const original: MailDraftContent = {
    mode: "new", to: "buyer@example.invalid", bcc: "archive@example.invalid",
    subject: "本地草稿 " + learningStaff.runId, body: "仅保存草稿，暂不发送。",
    attachments: [], attachmentIds: [],
  };
  const updated = { ...original, body: "Updated on mobile." };
  const tab = page.getByTestId("mail-drafts-tab");
  const composer = page.getByTestId("mail-composer");
  const body = composer.locator("textarea");
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  async function save(expected: MailDraftContent, revision: number) {
    const saved = await saveFromComposer(page);
    const rows = read();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatchObject({ revision, thread_id: null });
    for (const field of [expected.to, expected.bcc, expected.subject, expected.body]) {
      expect(JSON.stringify(row)).not.toContain(field);
    }
    expect(JSON.parse(decryptMailValue(row.content_enc, key))).toEqual(expected);
    expect(saved).toMatchObject({ id: row.id, revision, sendKey: row.send_key });
    expect(jobs()).toBe("0");
    return row;
  }

  // 管理员只登录并请求草稿接口，避免打开共享邮箱管理面板时初始化其他员工的发件资料。
  const admin = await browser.newPage();
  const outboundAttempts = await blockOutbound(page, admin);
  try {
    expect(read()).toEqual([]);
    await loginLearningUser(page, learningStaff);
    await openMail(page, "zh");
    await composer.getByLabel(zh.MailWorkspace.recipient, { exact: true }).fill(original.to);
    await composer.locator("details summary").click();
    await composer.locator("details input").fill(original.bcc);
    await composer.getByLabel(zh.MailWorkspace.subject, { exact: true }).fill(original.subject);
    await body.fill(original.body);
    const first = await save(original, 1);
    const { id, revision } = first;
    // 丢回执时相同初稿可查回，不能新建副本或覆盖同编号的其他内容。
    const replay = { id, revision: 0, threadId: null, composer: original };
    const receipt = await page.request.post(endpoint, { data: replay });
    expect(receipt.status()).toBe(200);
    expect(await receipt.json()).toMatchObject({ draft: { id, revision, sendKey: first.send_key } });
    await rejected(await page.request.post(endpoint, { data: { ...replay, composer: updated } }), 409);
    expect(read()).toEqual([first]);
    // 其他窗口删掉一页后，本页仍需得到可用总数以回退到上一页。
    const beyond = await page.request.get(endpoint + "?page=2");
    expect(beyond.status()).toBe(200);
    expect(await beyond.json()).toEqual({ drafts: [], totalCount: 1 });
    const detail = endpoint + "?id=" + id;
    const overwrite = { id, revision, threadId: null, composer: { ...original, body: "Should not replace" } };
    await tab.click();
    const open = page.getByTestId("mail-draft-open-" + id);
    await expect(open).toContainText(original.subject);
    await page.getByTestId("mail-draft-list").screenshot({ path: info.outputPath("drafts-zh-1440.png") });

    await loginLearningUser(admin, learningUser);
    const privateList = await admin.request.get(endpoint);
    expect(privateList.status()).toBe(200);
    expect(await privateList.json()).toMatchObject({ drafts: [], totalCount: 0 });
    await rejected(await admin.request.get(detail), 404);
    await rejected(await admin.request.post(endpoint, { data: overwrite }), 404);
    await rejected(await admin.request.delete(endpoint, { data: { id, revision } }), 404);
    expect(read()).toEqual([first]);

    await openMail(page, "en", true);
    await tab.click();
    await expect(open).toContainText(original.subject);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.getByTestId("mail-draft-list").screenshot({ path: info.outputPath("drafts-en-390.png") });
    await open.click();
    await expect(composer.getByLabel(en.MailWorkspace.recipient, { exact: true })).toHaveValue(original.to);
    await expect(composer.locator("details input")).toHaveValue(original.bcc);
    await expect(composer.getByLabel(en.MailWorkspace.subject, { exact: true })).toHaveValue(original.subject);
    await expect(body).toHaveValue(original.body);
    await body.fill(updated.body);
    const second = await save(updated, 2);
    expect(second.id).toBe(id);
    expect(second.send_key).not.toBe(first.send_key);
    await rejected(await page.request.post(endpoint, { data: overwrite }), 409);
    await rejected(await page.request.delete(endpoint, { data: { id, revision } }), 409);
    expect(read()).toEqual([second]);
    await tab.click();
    await expect(open).toContainText(updated.body);
    await page.getByTestId("mail-draft-delete-" + id).click();
    const confirm = page.getByRole("dialog", { name: en.MailWorkspace.draftDeleteTitle, exact: true });
    await confirm.getByRole("button", { name: en.DashboardFramework.confirm.accept, exact: true }).click();
    await expect(page.getByTestId("mail-draft-empty")).toBeVisible();
    expect(read()).toEqual([]);
    await rejected(await page.request.get(detail), 404);
    await openMail(page, "zh", true);
    await tab.click();
    await expect(page.getByTestId("mail-draft-empty")).toBeVisible();
    await expect(open).toHaveCount(0);
    expect(errors).toEqual([]);
    const remaining = read().length;
    expect(remaining).toBe(0);
    await info.attach("draft-receipt", {
      contentType: "application/json",
      body: JSON.stringify({ id, revisions: [first.revision, second.revision],
        remaining, outboundJobs: Number(jobs()), outboundAttempts: outboundAttempts() }),
    });
  } finally {
    await admin.close();
    // 即使页面校验中断也只清理本次创建的临时业务员草稿，账号由 learning 夹具销毁。
    executeLearningSql(`delete from public.mail_drafts where owner_id='${owner}';`);
    expect(read()).toEqual([]);
    expect(jobs()).toBe("0");
    expect(outboundAttempts()).toBe(0);
  }
});

for (const offline of [false, true]) {
  test(offline ? "离线输入后关闭标签，联网重开恢复正文并自动保存" : "停笔自动保存不清空编辑器，继续编辑同一草稿后可跨标签重开",
    async ({ page, context, learningStaff }, info) => {
      test.setTimeout(90_000);
      const { key } = await mailKeys();
      const owner = learningStaff.id;
      const blocked = await blockOutbound(context);
      const body = (tab: Page) => tab.getByTestId("mail-composer").locator("textarea");
      const status = (tab: Page) => tab.getByTestId("mail-draft-autosave");
      const initial = "临时邮件 " + learningStaff.runId;
      const latest = offline ? initial + " 离线编辑" : initial + " 第二次编辑";
      const errors: string[] = [];
      context.on("weberror", event => errors.push(event.error().name));
      async function saved(tab: Page, text: string, revision: number) {
        await expect(status(tab)).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
        await expect(body(tab)).toHaveValue(text);
        const rows = readDrafts(owner);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ thread_id: null, revision });
        expect(JSON.parse(decryptMailValue(rows[0].content_enc, key))).toMatchObject({ mode: "new", body: text });
        return rows[0];
      }
      let reopened: Page | undefined;
      try {
        await loginLearningUser(page, learningStaff);
        await openMail(page, "zh");
        expect(readDrafts(owner)).toEqual([]);
        let recorded: DraftRow | undefined;
        if (offline) {
          await context.setOffline(true);
          await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
          await body(page).fill(latest);
          // 断网标记可能立即出现。跨过 1.2 秒停笔窗口，再确认没有云端记录。
          await page.waitForTimeout(1_400);
          await expect(status(page)).toHaveAttribute("data-state", "offline", { timeout: 10_000 });
          await expect(body(page)).toHaveValue(latest);
          expect(readDrafts(owner)).toEqual([]);
        } else {
          for (const [index, text] of [initial, latest].entries()) {
            const started = performance.now();
            await Promise.all([
              page.waitForRequest(r => r.url() === endpoint && r.method() === "POST", { timeout: 10_000 }),
              body(page).fill(text),
            ]);
            // 请求应在停笔窗口后才发出，不能等待上一版的 saved 状态来判断下一版已落库。
            expect(performance.now() - started).toBeGreaterThanOrEqual(1_100);
            const current = await saved(page, text, index + 1);
            if (recorded) expect(current.id).toBe(recorded.id);
            recorded = current;
          }
        }
        // 保留同一登录上下文，关闭原标签后才恢复网络。新标签不继承原标签的会话存储。
        await page.close({ runBeforeUnload: false });
        await context.setOffline(false);
        reopened = await context.newPage();
        await openMail(reopened, "en");
        if (recorded) {
          await reopened.getByTestId("mail-drafts-tab").click();
          await reopened.getByTestId("mail-draft-open-" + recorded.id).click();
          await expect(body(reopened)).toHaveValue(latest);
          expect(readDrafts(owner)).toEqual([recorded]);
        } else {
          await expect(body(reopened)).toHaveValue(latest, { timeout: 10_000 });
          recorded = await saved(reopened, latest, 1);
        }
        await reopened.getByTestId("mail-composer").screenshot({ path: info.outputPath("autosave-reopened.png") });
        await info.attach("autosave", { contentType: "application/json",
          body: JSON.stringify({ offline, id: recorded.id, revision: recorded.revision }) });
        expect(errors).toEqual([]);
      } finally {
        if (!page.isClosed()) await page.close({ runBeforeUnload: false });
        await reopened?.close();
        await context.setOffline(false);
        executeLearningSql(`delete from public.mail_drafts where owner_id='${owner}';`);
        expect(readDrafts(owner)).toEqual([]);
        expect(executeLearningSql(`select count(*) from public.mail_outbound_jobs where actor_user_id='${owner}';`)).toBe("0");
        expect(blocked()).toBe(0);
      }
    });
}

test("新邮件和回复草稿同列，转交后原负责人失去回复权限，新负责人看不到私稿", async ({
  page, browser, learningStaff, learningNextStaff,
}, info) => {
  test.setTimeout(120_000);
  const { key, hashSecret } = await mailKeys();
  const owner = learningStaff.id;
  const recipient = learningNextStaff.id;
  const thread = randomUUID();
  const provider = "learning-drafts-" + thread;
  const subject = "Local conversation " + thread;
  const address = thread + "@example.invalid";
  const cipher = (value: string) => "'" + encryptMailValue(value, key) + "'";
  const row = `id='${thread}' and provider_thread_id='${provider}'`;
  const replyBody = "Private reply " + thread;
  const newBody = "Personal draft without a recipient";
  const next = await browser.newPage();
  const outboundAttempts = await blockOutbound(page, next);
  try {
    // 只借用本地邮箱编号。来信、已读位置和两名员工均为本次测试专用。
    executeLearningSql(`begin;
      insert into public.mail_threads(id,mailbox_id,provider_thread_id,assigned_user_id,subject_enc,
        customer_email_enc,customer_email_hash,ref_code,routing_source,last_message_at,last_inbound_at)
      select '${thread}',id,'${provider}','${owner}',${cipher(subject)},${cipher(address)},
        '${createBlindIndex(address, hashSecret)}','L-${thread}','manual',now(),now()
      from public.mail_shared_mailboxes;
      insert into public.mail_messages(mailbox_id,thread_id,provider_message_id,direction,from_enc,
        to_enc,cc_enc,bcc_enc,subject_enc,text_body_enc,html_body_enc,raw_headers_enc,occurred_at)
      select mailbox_id,id,'${provider}-inbound','inbound',${cipher(address)},${cipher("[]")},
        ${cipher("[]")},${cipher("[]")},subject_enc,${cipher("Local question")},${cipher("")},${cipher("{}")},now()
      from public.mail_threads where ${row};
      commit;`);
    expect(executeLearningSql(`select assigned_user_id from public.mail_threads where ${row};`)).toBe(owner);
    await loginLearningUser(next, learningNextStaff);
    await page.bringToFront();
    await loginLearningUser(page, learningStaff);
    await openMail(page, "zh");
    const body = page.getByTestId("mail-composer").locator("textarea");
    const tab = page.getByTestId("mail-drafts-tab");
    await body.fill(newBody);
    const fresh = await saveFromComposer(page);
    await page.getByTestId("mail-thread-" + thread).click();
    await expect(page.getByRole("heading", { name: subject, exact: true })).toBeVisible();
    await body.fill(replyBody);
    const reply = await saveFromComposer(page);
    const stored = readDrafts(owner);
    expect(stored).toHaveLength(2);
    expect(stored).toContainEqual(expect.objectContaining({ id: fresh.id, thread_id: null, revision: 1 }));
    const savedReply = stored.find(d => d.id === reply.id);
    expect(savedReply).toMatchObject({ thread_id: thread, revision: 1 });
    expect(JSON.parse(decryptMailValue(savedReply!.content_enc, key))).toMatchObject({
      mode: "reply", body: replyBody, subject, to: address,
    });
    await tab.click();
    const personal = page.getByTestId("mail-draft-open-" + fresh.id);
    const linked = page.getByTestId("mail-draft-open-" + reply.id);
    await expect(personal).toContainText(newBody);
    await expect(linked).toContainText(replyBody);
    await expect(linked).toContainText(zh.MailWorkspace.draftReply);
    await page.getByTestId("mail-draft-list").screenshot({ path: info.outputPath("drafts-mixed.png") });
    await linked.click();
    await expect(body).toHaveValue(replyBody);
    await expect(page.getByRole("heading", { name: subject, exact: true })).toBeVisible();
    await tab.click();
    await expect(linked).toBeVisible();

    // 只移动合成会话，避免调用会触发外部通知的流程。两封草稿保留原样以验证访问控制。
    expect(executeLearningSql(`update public.mail_threads set assigned_user_id='${recipient}', version=version+1
      where ${row} and assigned_user_id='${owner}' returning assigned_user_id;`)).toBe(recipient);
    const moved = await next.request.get(origin + "/api/mail/threads/" + thread);
    expect(await moved.json()).toMatchObject({ id: thread, assignedMemberId: recipient });
    const detail = endpoint + "?id=" + reply.id;
    await rejected(await next.request.get(detail), 404);
    expect(await (await next.request.get(endpoint)).json()).toMatchObject({ drafts: [], totalCount: 0 });
    await rejected(await page.request.get(detail), 404);
    const ref = { id: reply.id, revision: reply.revision };
    await rejected(await page.request.post(endpoint, { data: {
      ...ref, threadId: thread, composer: { ...reply.composer, body: "Access revoked" },
    } }), 404);
    await rejected(await page.request.delete(endpoint, { data: ref }), 404);
    const list = await (await page.request.get(endpoint)).json();
    expect(list).toMatchObject({ drafts: [{ id: fresh.id, threadId: null }], totalCount: 1 });
    expect(JSON.stringify(list)).not.toContain(replyBody);
    expect(readDrafts(owner)).toEqual(stored);
    // 保持草稿箱打开，等待页面自身的会话权限复核，不靠手动刷新清除旧摘要。
    await expect(linked).toHaveCount(0, { timeout: 25_000 });
    await expect(personal).toContainText(newBody);
    await personal.click();
    await expect(body).toHaveValue(newBody);
  } finally {
    await next.close();
    executeLearningSql(`begin;
      delete from public.mail_drafts where owner_id='${owner}';
      delete from public.mail_threads where ${row};
      commit;`);
    expect(readDrafts(owner)).toEqual([]);
    expect(executeLearningSql(`select (select count(*) from public.mail_threads where ${row})
      + (select count(*) from public.mail_thread_reads where thread_id='${thread}')
      + (select count(*) from public.mail_messages where thread_id='${thread}')
      + (select count(*) from public.mail_outbound_jobs where actor_user_id in ('${owner}','${recipient}'));`)).toBe("0");
    expect(outboundAttempts()).toBe(0);
  }
});
