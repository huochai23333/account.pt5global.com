import { expect, test, type Page } from "@playwright/test";
import type { ComponentProps } from "react";

import type { MailWorkspaceClient } from "@/components/dashboard/mail/mail-workspace-client";
import type {
  MailAgentProfile,
  MailThreadDetail,
  MailWorkspaceSummary,
  OutboundMessageInput,
} from "@/lib/mail/mail-types";
import { compileSalesLeadScreen } from "./helpers/compile-sales-lead-screen";
import { registerAutosaveCases } from "./helpers/mail-autosave";
import { createDraftStore, registerDraftCases } from "./helpers/mail-drafts";
import { checkPendingCcDraft, restoreLegacyCcDraft } from "./helpers/mail-legacy-cc";

let screen: Awaited<ReturnType<typeof compileSalesLeadScreen>>;
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  screen = await compileSalesLeadScreen(info.outputPath("fixture"), "mail-signature-screen.tsx");
});

const viewer = "00000000-0000-4000-9000-000000000001";
const colleague = "00000000-0000-4000-9000-000000000002";
const original = "Kind regards,\nAvery";
const thread: MailThreadDetail = {
  id: "00000000-0000-4000-9000-000000000003",
  subject: "Autumn order",
  customerEmail: "buyer@example.invalid",
  assignedDisplayName: "Avery",
  assignedMemberId: viewer,
  state: "waiting_pt5",
  refCode: "AV-2601",
  lastMessageAt: "2026-12-23T10:10:00Z",
  unread: false,
  version: 8,
  routingSource: "manual",
  nameHintMemberIds: [],
  readMessageId: null,
  messages: [],
};

function profile(memberId: string, admin = false): MailAgentProfile {
  const name = memberId === viewer ? "Avery" : "River";
  return {
    memberId,
    displayName: name,
    role: admin ? "administrator" : "salesman",
    aliasLocalPart: name.toLowerCase(),
    suggestedAliasLocalPart: name.toLowerCase(),
    refPrefix: name.toUpperCase(),
    suggestedRefPrefix: name.toUpperCase(),
    senderDisplayName: name,
    signatureHtml: memberId === viewer ? original : "Sales team\nRiver",
    enabled: true,
    version: memberId === viewer ? 5 : 12,
    feishuBound: true,
  };
}

const tabs = (page: Page) => page.getByTestId("mail-workspace-tabs").getByRole("button");
const card = (page: Page, id = viewer) => page.getByTestId("mail-agent-" + id);
const save = (page: Page, id = viewer) => card(page, id).getByRole("button", { name: /^(保存|Save)$/ });
const composer = (page: Page) => page.getByTestId("mail-composer");
const body = (page: Page) => composer(page).locator("textarea");
const preview = (page: Page) => composer(page).getByTestId("mail-signature-preview");
const send = (page: Page) => composer(page).getByRole("button", { name: /^(发送邮件|Send email)$/ });

async function workspace(page: Page, locale: string, isAdmin = false, missing = false) {
  const summary: MailWorkspaceSummary = {
    mailbox: { maskedEmail: "m***@example.invalid", health: "active", lastHealthyAt: null, lastError: null },
    counts: { waitingPt5: 1, waitingCustomer: 0, unread: 0, closed: 0, unassigned: 0, quarantined: 0 },
    canAdminister: isAdmin,
    feishuBound: true,
    senderProfileReady: true,
  };
  const state = {
    drafts: createDraftStore(viewer),
    // 管理员排在其他员工后面，避免错误地使用列表中第一个签名。
    agents: [...(isAdmin ? [profile(colleague)] : []), profile(viewer, isAdmin)],
    writes: [] as Pick<MailAgentProfile, "memberId" | "signatureHtml" | "version">[],
    messages: [] as OutboundMessageInput[],
    errors: [] as string[],
    reads: 0,
    failure: "none" as "none" | "save" | "reread" | "outbound",
  };
  page.on("pageerror", (error) => state.errors.push(error.message));
  page.on("console", (event) => {
    if (event.type() === "error" && !/Failed to load resource: .*(409|422)/.test(event.text()))
      state.errors.push(event.text());
  });

  // 全部请求均在本地拦截，发件队列、投递状态与资料读写都不连接真实系统。
  // next/link 在独立组件测试中读取路由配置，不加载开发环境变量。
  await page.addInitScript(() => {
    Object.assign(window, { process: { env: {} } });
  });
  await page.route("**/*", async (route) => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    const key = req.method() + " " + pathname;
    const json = (payload: unknown) => route.fulfill({ json: payload });
    if (origin === "http://localhost") {
      if (key === "GET /screen") {
        const props: ComponentProps<typeof MailWorkspaceClient> = {
          backHref: "/home",
          connectionFeedback: null,
          feishuFeedback: null,
          initialSummary: summary,
          initialThreads: [thread],
          initialTotalCount: 1,
          initialOwnProfile: missing ? null : state.agents.find((item) => item.memberId === viewer)!,
          initialAgents: [],
          initialRules: [],
          initialQuarantine: [],
          initialError: null,
          initialMetrics: null,
          viewerId: viewer,
          recoveryKey: Buffer.alloc(32, 7).toString("base64"),
          isAdmin,
        };
        return route.fulfill({
          contentType: "text/html",
          body:
            '<!doctype html><html lang="' +
            locale +
            '"><meta charset="utf-8">' +
            '<link rel="stylesheet" href="/app.css"><main id="screen"></main>' +
            '<script type="application/json" id="initial-workspace">' +
            JSON.stringify(props).replaceAll("<", "\\u003c") +
            '</script><script src="/app.js"></script></html>',
        });
      }
      if (key === "GET /app.js") return route.fulfill({ contentType: "application/javascript", body: screen.js });
      if (key === "GET /app.css") return route.fulfill({ contentType: "text/css", body: screen.css });
      if (key === "GET /api/mail/lead-links") return json({ items: [] });
      if (key === "GET /api/mail/assignable-agents")
        return json({ agents: [{ memberId: viewer, displayName: "Avery" }] });
      if (key === "GET /api/mail/workspace") return json(summary);
      if (pathname === "/api/mail/drafts") return state.drafts.handle(route);
      if (key === "HEAD /api/mail/threads/" + thread.id) return route.fulfill({ status: 204 });
      if (key === "GET /api/mail/threads/" + thread.id) return json(thread);
      if (key === "POST /api/mail/threads") return json({ threads: [thread], totalCount: 1 });
      if (key === "GET /api/mail/outbound") return json({ jobId: null });
      if (key === "POST /api/mail/outbound") {
        state.messages.push(req.postDataJSON());
        if (state.failure === "outbound")
          return route.fulfill({
            status: 422,
            json: { error: "Sender version changed", code: "confirmed_rejection" },
          });
        return json({ jobId: "simulated" });
      }
      if (key === "GET /api/mail/outbound/simulated") {
        state.drafts.confirmSent(state.messages.at(-1)?.idempotencyKey);
        return json({ status: "sent", lastError: null });
      }
      if (key === "GET /api/mail/agents") {
        state.reads++;
        return json({ agents: state.agents });
      }
      if (key === "PUT /api/mail/agents") {
        const input = req.postDataJSON();
        state.writes.push(input);
        const agent = state.agents.find((entry) => entry.memberId === input.memberId);
        if (!agent || agent.version !== input.version || state.failure === "save")
          return route.fulfill({ status: 409, json: { error: "Sender write rejected" } });
        agent.version++;
        if (state.failure !== "reread") agent.signatureHtml = input.signatureHtml;
        const { memberId, aliasLocalPart, refPrefix, version, enabled } = agent;
        return json({ memberId, aliasLocalPart, refPrefix, version, enabled });
      }
      if (isAdmin) {
        if (key === "GET /api/mail/health")
          return json({
            connected: true,
            authorized: true,
            subscribed: true,
            receiving: true,
            errors: [],
            outbound: "sent",
          });
        if (key === "GET /api/mail/metrics")
          return json({
            ...summary.counts,
            synchronizationQueue: 0,
            outboundQueue: 0,
            outboundFailures: 0,
            notificationQueue: 0,
          });
        if (key === "GET /api/mail/quarantine") return json({ items: [], totalCount: 0 });
        if (key === "GET /api/mail/intake-rules") return json({ rules: [] });
      }
    }
    state.errors.push(key);
    return route.abort("blockedbyclient");
  });
  await page.goto("http://localhost/screen");
  await expect(composer(page), state.errors.join("\n")).toBeVisible();
  return state;
}

registerAutosaveCases(workspace, thread, viewer);
registerDraftCases(workspace, thread, viewer);

async function readSignature(page: Page, expected: string) {
  await expect(preview(page)).toHaveCount(1);
  await expect(preview(page)).toHaveJSProperty("textContent", expected);
  await expect(preview(page)).toHaveCSS("white-space", "pre-wrap");
  await expect(preview(page).locator("*")).toHaveCount(0);
  await expect.poll(() => preview(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(1);
}

async function saveSignature(page: Page, id = viewer) {
  await save(page, id).click();
  await expect(page.getByText(/^(发件人配置已保存。|Sender settings saved\.)$/).first()).toBeVisible();
  await expect(save(page, id)).toBeEnabled();
}

for (const locale of ["zh", "en"]) {
  for (const width of [390, 1440]) {
    test("新建和回复仅预览一次签名，旧草稿移除抄送并保留密送 " + locale + " " + width, async ({ page }, info) => {
      test.setTimeout(30_000);
      await page.setViewportSize({ width, height: 920 });
      const state = await workspace(page, locale);
      await readSignature(page, original);
      await tabs(page).last().click();
      await expect(card(page, colleague)).toHaveCount(0);
      const input = card(page).locator("textarea");
      await expect(input).toHaveValue(original);
      await expect(card(page)).toContainText(/按回车键换行|Press Enter/);
      const name = locale === "zh" ? "陈晨 · 国际业务" : "Avery · Sales";
      const signature = name + "\n\nPT5 & Co.\nhello@example.invalid";
      await input.fill(name);
      await input.press("Enter");
      await input.press("Enter");
      await page.keyboard.insertText("PT5 & Co.");
      await input.press("Enter");
      await page.keyboard.insertText("hello@example.invalid");
      await expect(input).toHaveValue(signature);
      await tabs(page).first().click();
      await readSignature(page, original);
      expect(state.writes).toEqual([]);
      await tabs(page).last().click();
      await expect(input).toHaveValue(signature);
      await saveSignature(page);
      expect(state.reads).toBe(1);
      expect(state.writes).toEqual([
        expect.objectContaining({ memberId: viewer, version: 5, signatureHtml: signature }),
      ]);
      await card(page).screenshot({ path: info.outputPath("settings.png"), animations: "disabled" });
      await tabs(page).first().click();
      await readSignature(page, signature);
      await expect(body(page)).toHaveValue("");
      const cc = composer(page).getByText(/^(抄送|Cc)$/i);
      await expect(cc).toHaveCount(0);
      await page.getByTestId("mail-thread-" + thread.id).click();
      await expect(page.getByTestId("mail-new-message-panel")).toHaveCount(0);
      await readSignature(page, signature);
      await expect(cc).toHaveCount(0);
      const reply = width === 390;
      if (!reply) {
        await page.getByRole("button", { name: /^(新邮件|New email)$/ }).click();
        await expect(page.getByTestId("mail-new-message-panel")).toBeVisible();
        await composer(page).getByPlaceholder("customer@example.com").fill(thread.customerEmail);
        await composer(page)
          .getByRole("textbox", { name: /^(主题|Subject)$/ })
          .fill(thread.subject);
      }
      const text = locale === "zh" ? "您好，\n请查收更新后的报价。" : "Hello,\nPlease see the updated offer.";
      await restoreLegacyCcDraft(page, viewer, text, name);
      await readSignature(page, signature);
      await composer(page).screenshot({
        path: info.outputPath(reply ? "reply.png" : "new.png"),
        animations: "disabled",
      });
      await send(page).click();
      await expect(body(page)).toHaveValue("");
      expect(state.messages).toHaveLength(1);
      expect(state.messages[0]).toMatchObject({
        to: [thread.customerEmail],
        bcc: ["private@example.invalid"],
        textBody: text,
        htmlBody: "",
        signatureVersion: 6,
      });
      expect(state.messages[0].cc ?? []).toEqual([]);
      expect(JSON.stringify(state.messages[0])).not.toContain("legacy@example.invalid");
      expect(state.messages[0].threadId).toBe(reply ? thread.id : undefined);
      expect(JSON.stringify(state.messages[0])).not.toContain(name);
      await readSignature(page, signature);
      expect(state.errors).toEqual([]);
    });
  }
}

for (const found of [true, false]) {
  test("旧抄送草稿刷新两次后" + (found ? "核对原发送任务" : "确认任务不存在后等待手动发送"), async ({ page }) => {
    test.setTimeout(30_000);
    const state = await workspace(page, "zh");
    await checkPendingCcDraft(page, viewer, state.messages, found);
    expect(state.errors).toEqual([]);
  });
}

for (const locale of ["zh", "en"]) {
  test("管理员二次加载及编辑他人签名时始终预览本人已保存版本 " + locale, async ({ page }) => {
    await page.setViewportSize({ width: locale === "zh" ? 1440 : 390, height: 920 });
    const state = await workspace(page, locale, true);
    await tabs(page).last().click();
    await expect(card(page)).toBeVisible();
    expect(state.reads).toBe(1);
    await card(page, colleague).locator("textarea").fill("River personal signature");
    await saveSignature(page, colleague);
    await tabs(page).first().click();
    await readSignature(page, original);
    await tabs(page).last().click();
    await card(page).locator("textarea").fill("Avery\nOperations");
    await tabs(page).first().click();
    await readSignature(page, original);
    await tabs(page).last().click();
    await saveSignature(page);
    await tabs(page).first().click();
    await readSignature(page, "Avery\nOperations");
    expect(state.reads).toBe(3);
    expect(state.writes.map((item) => item.memberId)).toEqual([colleague, viewer]);
    expect(state.errors).toEqual([]);
  });
}

for (const failure of ["save", "reread"] as const) {
  test("写入被拒或同版本重读内容不符时保留原签名 " + failure, async ({ page }) => {
    const state = await workspace(page, "zh");
    state.failure = failure;
    await tabs(page).last().click();
    await card(page).locator("textarea").fill("Unconfirmed signature");
    await save(page).click();
    await expect(
      page.getByText(failure === "save" ? "Sender write rejected" : "发件人配置保存结果没有确认完整。").first(),
    ).toBeVisible();
    await tabs(page).first().click();
    await readSignature(page, original);
    expect(state.writes).toHaveLength(1);
    expect(state.reads).toBe(failure === "save" ? 0 : 1);
    expect(state.errors).toEqual([]);
  });
}

test("纯文本长行自动折行，签名清空保存后移除预览并保留正文", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 920 });
  const state = await workspace(page, "zh");
  await body(page).fill("保留这段正文");
  await tabs(page).last().click();
  const value = "Avery <hello@example.invalid>\n" + "long".repeat(80);
  await card(page).locator("textarea").fill(value);
  await saveSignature(page);
  await tabs(page).first().click();
  await readSignature(page, value);
  await tabs(page).last().click();
  await card(page).locator("textarea").fill("");
  await saveSignature(page);
  await tabs(page).first().click();
  await expect(preview(page)).toHaveCount(0);
  await expect(page.getByTestId("mail-signature-empty")).toContainText("我的发件设置");
  await expect(body(page)).toHaveValue("保留这段正文");
  expect(state.writes.map((item) => item.signatureHtml)).toEqual([value, ""]);
  expect(state.errors).toEqual([]);
});

test("未能读取发件资料时提示暂不可预览，不将其当成已清空", async ({ page }) => {
  const state = await workspace(page, "en", false, true);
  await expect(page.getByTestId("mail-signature-unavailable")).toBeVisible();
  await expect(page.getByTestId("mail-signature-empty")).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test("签名版本变更拒绝入队后保留草稿，刷新后仅显示新签名", async ({ page }) => {
  const state = await workspace(page, "zh");
  await page.getByTestId("mail-thread-" + thread.id).click();
  await expect(page.getByTestId("mail-new-message-panel")).toHaveCount(0);
  await body(page).fill("Please confirm.");
  state.failure = "outbound";
  await send(page).click();
  await expect(page.getByText("Sender version changed").first()).toBeVisible();
  await expect(body(page)).toHaveValue("Please confirm.");
  await expect(send(page)).toBeEnabled();
  await readSignature(page, original);
  state.agents[0].version++;
  state.agents[0].signatureHtml = "New sender\nSecond line";
  await page.reload();
  await readSignature(page, state.agents[0].signatureHtml);
  await expect(body(page)).toHaveValue("Please confirm.");
  expect(state.messages).toHaveLength(1);
  expect(state.messages[0]).toMatchObject({ textBody: "Please confirm.", signatureVersion: 5 });
  expect(state.errors).toEqual([]);
});
