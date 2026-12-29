import { expect, test, type Page } from "@playwright/test";

import type { MailThreadDetail } from "@/lib/mail/mail-types";
import { draftForm, pauseDraftTimers, type Workspace } from "./mail-drafts";

const { editor, body, to, subject, saveDraft, addAttachment } = draftForm;
const endpoint = "http://localhost/api/mail/drafts";
const interval = 1_200;
const status = (page: Page) => page.getByTestId("mail-draft-autosave");
const send = (page: Page) => editor(page).getByRole("button", { name: "发送邮件", exact: true });

async function expectStatus(page: Page, expected: string) {
  await expect(status(page)).toHaveAttribute("data-state", expected);
  await expect(status(page)).toBeVisible();
}

async function connection(page: Page, online: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value });
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  }, online);
}

async function hide(page: Page, event: "pagehide" | "visibilitychange") {
  await page.evaluate((type) => {
    if (type === "pagehide") {
      window.dispatchEvent(new PageTransitionEvent(type));
    } else {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event(type));
    }
  }, event);
}

export function registerAutosaveCases(workspace: Workspace, thread: MailThreadDetail, viewer: string) {
  async function start(page: Page, locale = "zh") {
    await pauseDraftTimers(page);
    return workspace(page, locale);
  }

  function localBody(page: Page) {
    return page.evaluate((id) => {
      const raw = sessionStorage.getItem("pt5:mail-draft:" + id);
      return raw ? JSON.parse(raw).composer.body : null;
    }, viewer);
  }

  test("自动保存从最后一次输入计时，连续编辑沿用原编号，手动退出不重复写入", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 920 });
    const { drafts, messages, errors } = await start(page);
    await body(page).fill("Part one");
    await expectStatus(page, "pending");
    await page.clock.runFor(900);
    await body(page).fill("Part one and two");
    await page.clock.runFor(interval - 1);
    await expectStatus(page, "pending");
    expect(drafts.writes).toEqual([]);
    await page.clock.runFor(1);
    await expectStatus(page, "saved");
    await expect(body(page)).toHaveValue("Part one and two");
    const { id } = drafts.writes[0];
    expect(drafts.writes[0]).toMatchObject({ revision: 0, threadId: null, composer: { body: "Part one and two" } });
    await body(page).fill("Final copy");
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    expect(drafts.writes[1]).toMatchObject({ id, revision: 1, composer: { body: "Final copy" } });
    await expect(body(page)).toHaveValue("Final copy");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await saveDraft(page);
    await page.clock.runFor(3 * interval);
    expect(drafts.writes).toHaveLength(2);
    expect(drafts.records.size).toBe(1);
    expect(drafts.records.get(id)?.revision).toBe(2);
    expect(await localBody(page)).toBeNull();
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("自动保存请求尚未返回时可继续输入，慢回执不覆盖较新的正文", async ({ page }) => {
    const { drafts, errors, messages } = await start(page, "en");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    // 只延迟首个请求。第二次若未等待首版回执，会先进入模拟服务端，暴露错序写入。
    await page.route(endpoint, async (route) => {
      await gate;
      await route.fallback();
    }, { times: 1 });
    try {
      await body(page).fill("First version");
      await page.clock.runFor(interval);
      await expectStatus(page, "saving");
      await expect(body(page)).toBeEditable();
      await body(page).fill("Newer text");
      await body(page).fill("Newest text");
      await page.clock.runFor(interval * 2);
      expect(await localBody(page)).toBe("Newest text");
      expect(drafts.writes).toHaveLength(0);
    } finally {
      release();
    }
    await expect.poll(async () => {
      await page.clock.runFor(interval);
      return drafts.writes.length;
    }).toBe(2);
    await expectStatus(page, "saved");
    const { id } = drafts.writes[0];
    expect(drafts.writes[0]).toMatchObject({ revision: 0, composer: { body: "First version" } });
    expect(drafts.writes[1]).toMatchObject({ id, revision: 1, composer: { body: "Newest text" } });
    expect(drafts.records.get(id)?.composer.body).toBe("Newest text");
    await expect(body(page)).toHaveValue("Newest text");
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const event of ["pagehide", "visibilitychange"] as const) {
    test("自动保存尚未到期时提前提交 " + event, async ({ page }) => {
      const { drafts, messages, errors } = await start(page);
      await body(page).fill("Before leaving");
      await expectStatus(page, "pending");
      await page.clock.runFor(100);
      expect(drafts.writes).toHaveLength(0);
      await hide(page, event);
      await expect.poll(() => drafts.records.size).toBe(1);
      await page.clock.runFor(2 * interval);
      await expect(body(page)).toHaveValue("Before leaving");
      expect(drafts.writes).toHaveLength(1);
      expect(drafts.writes[0].composer.body).toBe("Before leaving");
      expect(messages).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("自动保存前手动存稿只写入一次，退出后不生成空白草稿", async ({ page }) => {
    const { drafts, messages, errors } = await start(page);
    await body(page).fill("Manual first");
    await expectStatus(page, "pending");
    await page.clock.runFor(600);
    await saveDraft(page);
    await page.clock.runFor(interval * 2);
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.writes[0].composer.body).toBe("Manual first");
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("首次自动保存前立即发送，查询中断后仍可找回已确认的草稿", async ({ page }) => {
    const { drafts, messages, errors } = await start(page);
    let savedBeforeLookup = false;
    await page.route(/\/api\/mail\/outbound\?/, (route) => {
      const draft = drafts.records.get(drafts.writes[0]?.id);
      savedBeforeLookup = draft?.revision === 1 && new URL(route.request().url()).searchParams.get("key") === "draft:" + draft.sendKey;
      return route.abort("failed");
    });
    await to(page).fill(thread.customerEmail);
    await subject(page).fill(thread.subject);
    await body(page).fill("Send immediately");
    await expectStatus(page, "pending");
    await send(page).click();
    await expect(editor(page).getByRole("button", { name: "继续核对发送结果" })).toBeEnabled();
    expect(savedBeforeLookup).toBe(true);
    await page.close();
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.records.get(drafts.writes[0].id)?.composer.body).toBe("Send immediately");
    expect(messages).toEqual([]);
    expect(errors.filter((error) => !/Failed to load resource: net::ERR_FAILED/.test(error))).toEqual([]);
  });

  test("自动保存后立即改稿发送，先保存最终版，确认投递后不再生成草稿", async ({ page }) => {
    const { drafts, messages, errors } = await start(page);
    await to(page).fill(thread.customerEmail);
    await subject(page).fill(thread.subject);
    await body(page).fill("Previous version");
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    const { id } = drafts.writes[0];
    await body(page).fill("Ready to send");
    await expectStatus(page, "pending");
    await send(page).click();
    await expect.poll(() => messages.length).toBe(1);
    expect(drafts.writes).toHaveLength(2);
    expect(drafts.writes[1]).toMatchObject({ id, revision: 1, composer: { body: "Ready to send" } });
    expect(messages[0]).toMatchObject({
      textBody: "Ready to send", idempotencyKey: "draft:" + drafts.records.get(id)!.sendKey,
    });
    await expect.poll(async () => {
      await page.clock.runFor(500);
      return drafts.records.size;
    }).toBe(0);
    await expect(body(page)).toHaveValue("");
    await page.clock.runFor(2 * interval);
    expect(drafts.records.size).toBe(0);
    expect(drafts.writes).toHaveLength(2);
    expect(messages).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("自动保存保持离线输入，重连后只提交最新内容", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await connection(page, false);
    await body(page).fill("Offline text");
    await page.clock.runFor(interval);
    await expectStatus(page, "offline");
    await body(page).fill("Offline edits");
    await page.clock.runFor(2 * interval);
    expect(drafts.writes).toEqual([]);
    expect(await localBody(page)).toBe("Offline edits");
    await connection(page, true);
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.writes[0].composer.body).toBe("Offline edits");
    await expect(body(page)).toHaveValue("Offline edits");
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("自动保存请求中断保留本地备份，恢复网络后重试同一草稿", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    let failedId = "";
    await page.route(endpoint, (route) => {
      failedId = route.request().postDataJSON().id;
      return route.abort("failed");
    }, { times: 1 });
    await body(page).fill("Retain this");
    await page.clock.runFor(interval);
    await expectStatus(page, "error");
    expect(failedId).not.toEqual("");
    expect(await localBody(page)).toBe("Retain this");
    await expect(body(page)).toHaveValue("Retain this");
    await connection(page, false);
    await connection(page, true);
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.writes[0]).toMatchObject({ id: failedId, revision: 0, composer: { body: "Retain this" } });
    expect(messages).toEqual([]);
    expect(errors.filter((error) => !/Failed to load resource: net::ERR_FAILED/.test(error))).toEqual([]);
  });

  test("自动保存离线副本加密保存，关闭原标签后新标签恢复并清理", async ({ page }) => {
    const context = page.context();
    const first = await start(page);
    const recovery = (tab: Page) => tab.evaluate((user) => Object.keys(localStorage)
      .filter((key) => key.startsWith("pt5:mail-draft-recovery:v1:" + user + ":"))
      .map((key) => localStorage.getItem(key)), viewer);
    const text = "Draft survives closing this tab";
    await connection(page, false);
    await body(page).fill(text);
    await expectStatus(page, "offline");
    await expect.poll(() => recovery(page)).toHaveLength(1);
    expect(JSON.stringify(await recovery(page))).not.toContain(text);
    await page.close();
    expect(first.drafts.writes).toEqual([]);
    expect(first.errors).toEqual([]);

    const next = await context.newPage();
    const second = await start(next);
    await expect(body(next)).toHaveValue(text);
    await expectStatus(next, "pending");
    await next.clock.runFor(interval);
    await expectStatus(next, "saved");
    expect(second.drafts.writes).toHaveLength(1);
    expect(second.drafts.writes[0].composer.body).toBe(text);
    await expect.poll(() => recovery(next)).toHaveLength(0);
    expect(second.messages).toEqual([]);
    expect(second.errors).toEqual([]);
  });

  test("自动保存遇到版本冲突时不覆盖其他页面的修改", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await body(page).fill("First version");
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    const { id } = drafts.writes[0];
    const first = drafts.records.get(id)!;
    drafts.records.set(id, { ...first, revision: 2, composer: { ...first.composer, body: "Other tab" } });
    await body(page).fill("My local update");
    await page.clock.runFor(interval);
    await expectStatus(page, "conflict");
    await page.clock.runFor(3 * interval);
    expect(drafts.writes).toHaveLength(2);
    expect(drafts.records.get(id)?.composer.body).toBe("Other tab");
    await expect(body(page)).toHaveValue("My local update");
    expect(await localBody(page)).toBe("My local update");
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("自动保存成功但回执丢失，重连及刷新后沿用原编号和版本", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    drafts.loseReceipt();
    await body(page).fill("Server kept this");
    await page.clock.runFor(interval);
    await expectStatus(page, "error");
    const { id } = drafts.writes[0];
    expect(drafts.records.get(id)?.revision).toBe(1);
    expect(await localBody(page)).toBe("Server kept this");
    await connection(page, false);
    await connection(page, true);
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    await page.reload();
    await expect(body(page)).toHaveValue("Server kept this");
    await page.clock.runFor(2 * interval);
    expect(drafts.records.size).toBe(1);
    expect(drafts.records.get(id)?.revision).toBe(1);
    expect(drafts.writes.every((entry) => entry.id === id && entry.revision === 0)).toBe(true);
    expect(messages).toEqual([]);
    expect(errors.filter((error) => !/Failed to load resource: net::ERR_FAILED/.test(error))).toEqual([]);
  });

  test("自动保存发现另一页面已删除草稿，不擅自重新创建", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await body(page).fill("Original");
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    drafts.records.delete(drafts.writes[0].id);
    await body(page).fill("My local copy");
    await page.clock.runFor(interval);
    await expectStatus(page, "unavailable");
    await page.clock.runFor(interval * 2);
    expect(drafts.writes).toHaveLength(2);
    expect(drafts.records.size).toBe(0);
    await expect(body(page)).toHaveValue("My local copy");
    expect(messages).toEqual([]);
    expect(errors.filter((error) => !/Failed to load resource: .*404/.test(error))).toEqual([]);
  });

  test("自动保存跳过尚待核对的本地发送任务及离页事件", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await page.evaluate((user) => {
      const composer = {
        mode: "new", body: "Pending job", to: "invoice@example.invalid", subject: "Pending",
        bcc: "", attachmentIds: [], attachments: [],
      };
      sessionStorage.setItem("pt5:mail-draft:" + user, JSON.stringify({ composer, threadId: null }));
      const intent = { key: crypto.randomUUID(), fingerprint: "", jobId: "existing" };
      sessionStorage.setItem("pt5:pending-mail-send:" + user, JSON.stringify(intent));
    }, viewer);
    await page.reload();
    await expect(body(page)).toHaveValue("Pending job");
    await expect(editor(page).getByRole("button", { name: "继续核对发送结果" })).toBeEnabled();
    await page.clock.runFor(2 * interval);
    await hide(page, "pagehide");
    await page.clock.runFor(2 * interval);
    expect(drafts.writes).toEqual([]);
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("自动保存仅在实际编辑回复后生效并关联原会话", async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await page.getByTestId("mail-thread-" + thread.id).click();
    await expect(subject(page)).toBeDisabled();
    await page.clock.runFor(2 * interval);
    expect(drafts.writes).toEqual([]);
    await body(page).fill("Typed reply");
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.writes[0]).toMatchObject({
      threadId: thread.id, revision: 0,
      composer: { mode: "reply", body: "Typed reply", to: thread.customerEmail, subject: thread.subject },
    });
    await expect(body(page)).toHaveValue("Typed reply");
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const late of [false, true]) test("自动保存移除过期附件后恢复保存正文，422 " + (late ? "迟到" : "先到"), async ({ page }) => {
    const { drafts, errors, messages } = await start(page);
    await body(page).fill("Original attachment");
    await addAttachment(page);
    await page.clock.runFor(interval);
    await expectStatus(page, "saved");
    const { id } = drafts.writes[0];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(endpoint, async (route) => {
      if (late) await gate;
      await route.fulfill({ status: 422, json: { code: "draft_attachment_unavailable", error: "Expired" } });
    }, { times: 1 });
    await body(page).fill("Reattach this file");
    await page.clock.runFor(interval);
    await expectStatus(page, late ? "saving" : "expired");
    await expect(body(page)).toHaveValue("Reattach this file");
    await editor(page).getByRole("button", { name: "移除附件 quote.txt" }).click();
    release();
    await expect.poll(async () => { await page.clock.runFor(interval); return drafts.writes.length; }).toBe(2);
    await expectStatus(page, "saved");
    expect(drafts.writes).toHaveLength(2);
    expect(drafts.writes[1]).toMatchObject({ id, revision: 1, composer: { body: "Reattach this file", attachmentIds: [] } });
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });
}
