import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { expect, test, type Page, type Route } from "@playwright/test";

import type { MailDraftContent, MailDraftDetail } from "@/lib/mail/mail-draft-types";
import type { MailThreadDetail, OutboundMessageInput } from "@/lib/mail/mail-types";

type Write = {
  viewerId: string;
  id: string;
  revision: number;
  threadId: string | null;
  composer: MailDraftContent;
};

// 仅复现草稿请求与回执。所有记录均归本测试所有，不连接任何邮箱、数据库或队列。
export function createDraftStore(viewer: string) {
  let dropNextReceipt = false;
  const records = new Map<string, MailDraftDetail>();
  const writes: Write[] = [];
  const deletes: Pick<Write, "id" | "revision">[] = [];
  const reads: string[] = [];
  async function handle(route: Route) {
    const request = route.request();
    const query = new URL(request.url()).searchParams;
    const result = (json: unknown, status = 200) => route.fulfill({ json, status });
    const conflict = () => result({ code: "draft_conflict", error: "Draft conflict" }, 409);
    const unavailable = () => result({ code: "draft_unavailable", error: "Draft unavailable" }, 404);
    if (request.method() === "GET") {
      const id = query.get("id");
      if (id) {
        reads.push(id);
        const draft = records.get(id);
        return draft ? result({ draft }) : unavailable();
      }
      const page = Number(query.get("page"));
      expect(page).toBeGreaterThan(0);
      const rows = [...records.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const drafts = rows.slice((page - 1) * 20, page * 20).map((draft) => {
        const summary: Partial<MailDraftDetail> = { ...draft };
        delete summary.composer;
        delete summary.unavailableAttachmentIds;
        return summary;
      });
      return result({ drafts, totalCount: records.size });
    }
    const input: Write = request.postDataJSON();
    const { id, revision } = input;
    const current = records.get(id);
    if (request.method() === "DELETE") {
      deletes.push(input);
      if (!current || current.revision !== revision) return conflict();
      records.delete(id);
      return result({ deletedId: id });
    }
    expect(request.method()).toBe("POST");
    writes.push(input);
    expect(input.viewerId).toBe(viewer);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const { composer, threadId } = input;
    if (!current && revision > 0) return unavailable();
    // 服务端仅在版本和内容完全一致时重放已持久化的回执。
    if (current?.revision === revision + 1 && current.threadId === threadId &&
        isDeepStrictEqual(current.composer, composer)) return result({ draft: current });
    if ((current?.revision ?? 0) !== revision) return conflict();
    const draft: MailDraftDetail = {
      id, revision: revision + 1, threadId, composer,
      sendKey: randomUUID(), updatedAt: new Date().toISOString(),
      to: composer.to, subject: composer.subject, preview: composer.body.trim().replace(/\s+/g, " ").slice(0, 120),
      attachmentCount: composer.attachments.length, sendStatus: null, unavailableAttachmentIds: [],
    };
    records.set(id, draft);
    if (dropNextReceipt) {
      dropNextReceipt = false;
      return route.abort("failed");
    }
    return result({ draft });
  }

  // 只有发送任务已确认时服务端才移除该版本。错误或其他草稿的发送标识不能清掉本稿。
  function confirmSent(key?: string) {
    for (const draft of records.values()) {
      if (key === "draft:" + draft.sendKey) records.delete(draft.id);
    }
  }
  return { records, writes, deletes, reads, handle, confirmSent, loseReceipt: () => { dropNextReceipt = true; } };
}

export type Workspace = (page: Page, locale: string, admin?: boolean) => Promise<{
  drafts: ReturnType<typeof createDraftStore>;
  errors: string[];
  messages: OutboundMessageInput[];
  failure: "none" | "save" | "reread" | "outbound";
}>;

const editor = (page: Page) => page.getByTestId("mail-composer");
const to = (page: Page) => editor(page).getByPlaceholder("customer@example.com");
const subject = (page: Page) => editor(page).getByRole("textbox", { name: /^(主题|Subject)$/ });
const body = (page: Page) => editor(page).locator("textarea");
const bcc = (page: Page) => editor(page).getByPlaceholder(/^(密送邮箱|Bcc addresses)$/);
const tab = (page: Page) => page.getByTestId("mail-drafts-tab");
const list = (page: Page) => page.getByTestId("mail-draft-list");
const open = (page: Page, id: string) => page.getByTestId("mail-draft-open-" + id);
const remove = (page: Page, id: string) => page.getByTestId("mail-draft-delete-" + id);

async function saveDraft(page: Page) {
  await page.getByTestId("mail-save-draft").click();
  await expect(body(page)).toHaveValue("");
  await expect(to(page)).toHaveValue("");
  await expect(subject(page)).toHaveValue("");
}

async function addAttachment(page: Page) {
  const attachmentId = randomUUID();
  await page.route("http://localhost/api/mail/attachments", (route) =>
    route.fulfill({ json: { attachmentId, filename: "quote.txt" } }), { times: 1 });
  await editor(page).locator('input[type="file"]').setInputFiles({
    name: "quote.txt", mimeType: "text/plain", buffer: Buffer.from("Local quotation"),
  });
  await expect(editor(page).getByText(/quote\.txt ·/)).toBeVisible();
  return attachmentId;
}

// 只推进浏览器内的计时器，网络请求与 React 仍由真实事件驱动。
export async function pauseDraftTimers(page: Page) {
  await page.clock.install({ time: new Date("2026-12-23T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-23T10:01:00Z"));
}

export const draftForm = { editor, body, to, subject, saveDraft, addAttachment };

export function registerDraftCases(workspace: Workspace, thread: MailThreadDetail, viewer: string) {
  for (const locale of ["zh", "en"]) {
    for (const width of [390, 1440]) {
      test(`草稿箱保存新邮件和回复、重开、修改并确认删除 ${locale} ${width}`, async ({ page }, info) => {
        test.setTimeout(35_000);
        await page.setViewportSize({ width, height: 920 });
        // 这些用例验证用户在自动保存前手动存稿，附件处理不应受测试机速度影响。
        await pauseDraftTimers(page);
        const { drafts, errors, messages } = await workspace(page, locale, width === 1440);
        const address = "invoice@example.invalid";
        const hidden = "private@example.invalid";
        const firstSubject = "Invoice " + "A".repeat(65);
        await to(page).fill(address);
        await subject(page).fill(firstSubject);
        await editor(page).locator("summary", { hasText: /添加密送|Add Bcc/ }).click();
        await bcc(page).fill(hidden);
        await body(page).fill("First message");
        const attachment = await addAttachment(page);
        expect(drafts.writes).toEqual([]);
        await saveDraft(page);
        expect(drafts.writes).toHaveLength(1);
        const first = drafts.writes[0];
        expect(first).toMatchObject({ revision: 0, threadId: null });
        expect(first.composer).toEqual({
          mode: "new", to: address, subject: firstSubject, body: "First message", bcc: hidden,
          attachments: [{ id: attachment, name: "quote.txt" }], attachmentIds: [attachment],
        });
        await page.getByTestId("mail-thread-" + thread.id).click();
        await expect(subject(page)).toBeDisabled();
        await body(page).fill("Independent reply");
        await saveDraft(page);
        const reply = drafts.writes[1];
        expect(reply.id).not.toBe(first.id);
        expect(reply).toMatchObject({
          revision: 0, threadId: thread.id,
          composer: { mode: "reply", bcc: "", body: "Independent reply", attachmentIds: [] },
        });
        await expect.poll(() => page.evaluate((user) => sessionStorage.getItem("pt5:mail-draft:" + user), viewer)).toBeNull();
        // 刷新后从远端列表和详情恢复，不能靠上一次编辑器的内存状态通过。
        await page.reload();
        await expect(body(page)).toHaveValue("");
        await tab(page).click();
        await expect(open(page, first.id)).toBeVisible();
        await expect(open(page, reply.id)).toBeVisible();
        await expect(list(page)).not.toContainText(hidden);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        await list(page).screenshot({ path: info.outputPath("drafts.png"), animations: "disabled" });
        await open(page, first.id).click();
        await expect(body(page)).toHaveValue("First message");
        await expect(to(page)).toHaveValue(address);
        await expect(subject(page)).toHaveValue(firstSubject);
        await expect(bcc(page)).toHaveValue(hidden);
        await expect(editor(page).getByText(/quote\.txt ·/)).toBeVisible();
        await body(page).fill("Revised message");
        await saveDraft(page);
        expect(drafts.writes[2]).toMatchObject({ id: first.id, revision: 1, composer: { body: "Revised message" } });
        expect(drafts.records.size).toBe(2);
        await tab(page).click();
        await remove(page, first.id).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: /^(暂不操作|Not now)$/ }).click();
        expect(drafts.deletes).toEqual([]);
        await remove(page, first.id).click();
        await dialog.getByRole("button", { name: /^(确认操作|Confirm)$/ }).click();
        await expect(open(page, first.id)).toHaveCount(0);
        await expect(open(page, reply.id)).toBeVisible();
        expect(drafts.deletes).toEqual([{ id: first.id, revision: 2 }]);
        await open(page, reply.id).click();
        await expect(body(page)).toHaveValue("Independent reply");
        await expect(subject(page)).toBeDisabled();
        await expect(subject(page)).toHaveValue(thread.subject);
        await expect(to(page)).toHaveValue(thread.customerEmail);
        expect(drafts.reads).toEqual(expect.arrayContaining([first.id, reply.id]));
        expect(messages).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  }

  test("已保存回复在拒绝入队后保留，确认发送后仅移除对应草稿", async ({ page }) => {
    const state = await workspace(page, "zh");
    await body(page).fill("Keep this incomplete message");
    await saveDraft(page);
    await page.getByTestId("mail-thread-" + thread.id).click();
    await expect(subject(page)).toBeDisabled();
    await body(page).fill("Reply text");
    await saveDraft(page);
    const [other, reply] = state.drafts.writes;
    await tab(page).click();
    await open(page, reply.id).click();
    await expect(body(page)).toHaveValue("Reply text");
    const send = editor(page).getByRole("button", { name: "发送邮件", exact: true });
    state.failure = "outbound";
    await send.click();
    await expect(page.getByText("Sender version changed").first()).toBeVisible();
    await expect(body(page)).toHaveValue("Reply text");
    expect(state.drafts.records.size).toBe(2);
    state.failure = "none";
    await send.click();
    await expect(body(page)).toHaveValue("");
    expect(state.messages).toHaveLength(2);
    for (const message of state.messages) {
      expect(message).toMatchObject({ threadId: thread.id, textBody: "Reply text", to: [thread.customerEmail] });
      expect(message.idempotencyKey).toMatch(/^draft:[a-f0-9-]{36}$/);
    }
    expect([...state.drafts.records.keys()]).toEqual([other.id]);
    expect(state.drafts.deletes).toEqual([]);
    await tab(page).click();
    await expect(open(page, other.id)).toBeVisible();
    await expect(open(page, reply.id)).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test("草稿在其他页面更新后拒绝覆盖，当前输入仍可恢复", async ({ page }) => {
    const { drafts, messages, errors } = await workspace(page, "zh");
    await body(page).fill("Initial body");
    await saveDraft(page);
    const { id } = drafts.writes[0];
    await tab(page).click();
    await open(page, id).click();
    await expect(body(page)).toHaveValue("Initial body");
    const current = drafts.records.get(id)!;
    drafts.records.set(id, { ...current, revision: 2, composer: { ...current.composer, body: "Other update" } });
    await body(page).fill("Local edits");
    const conflict = page.waitForResponse((r) => r.url().endsWith("/api/mail/drafts") && r.status() === 409);
    await page.getByTestId("mail-save-draft").click();
    await conflict;
    await expect(page.getByTestId("mail-save-draft")).toBeEnabled();
    await expect(body(page)).toHaveValue("Local edits");
    await page.reload();
    await expect(body(page)).toHaveValue("Local edits");
    expect(drafts.records.get(id)?.composer.body).toBe("Other update");
    expect(drafts.writes).toHaveLength(2);
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("回复的会话已转交，草稿详情拒绝访问后立即清除旧列表", async ({ page }) => {
    const { drafts, messages, errors } = await workspace(page, "zh");
    await page.getByTestId("mail-thread-" + thread.id).click();
    await expect(subject(page)).toBeDisabled();
    await body(page).fill("Private reply");
    await saveDraft(page);
    const { id } = drafts.writes[0];
    await tab(page).click();
    await expect(open(page, id)).toContainText("Private reply");
    // 失去会话访问权与记录不存在共用 404 回执，下一次读取列表也不再返回这封回复。
    drafts.records.delete(id);
    await open(page, id).click();
    await expect(page.getByText("这封草稿已不存在或你已无权查看。").first()).toBeVisible();
    await expect(page.getByTestId("mail-draft-empty")).toBeVisible();
    await expect(list(page)).not.toContainText("Private reply");
    expect(await page.evaluate((user) => sessionStorage.getItem("pt5:mail-draft:" + user), viewer)).toBeNull();
    expect(drafts.reads).toEqual([id]);
    expect(drafts.deletes).toEqual([]);
    expect(messages).toEqual([]);
    expect(errors.filter((error) => !/Failed to load resource: .*404/.test(error))).toEqual([]);
  });

  test("未决的已存草稿只核对原发送任务，查不到任务时也不重新入队", async ({ page }) => {
    const { drafts, messages, errors } = await workspace(page, "zh");
    await to(page).fill("invoice@example.invalid");
    await subject(page).fill("Pending");
    await body(page).fill("Sending once");
    await saveDraft(page);
    const { id } = drafts.writes[0];
    const draft = drafts.records.get(id)!;
    draft.sendStatus = "processing";
    await tab(page).click();
    await expect(remove(page, id)).toBeDisabled();
    await open(page, id).click();
    await expect(body(page)).toHaveValue("Sending once");
    await expect(body(page)).toBeDisabled();
    await expect(page.getByTestId("mail-save-draft")).toBeDisabled();
    const check = editor(page).getByRole("button", { name: "继续核对发送结果" });
    const status = page.waitForResponse((r) => new URL(r.url()).searchParams.get("key") === "draft:" + draft.sendKey);
    await check.click();
    await status;
    await expect(check).toBeEnabled();
    await expect(body(page)).toHaveValue("Sending once");
    // 这版仍由服务端锁定，返回草稿箱后可以另写一封。
    await tab(page).click();
    await expect(remove(page, id)).toBeDisabled();
    await list(page).getByRole("button", { name: "新邮件", exact: true }).click();
    await expect(body(page)).toBeEnabled();
    await expect(body(page)).toHaveValue("");
    await tab(page).click();
    await open(page, id).click();
    await expect(body(page)).toBeDisabled();
    await expect(body(page)).toHaveValue("Sending once");
    expect(drafts.writes).toHaveLength(1);
    expect(drafts.deletes).toEqual([]);
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("删除草稿箱末页唯一一封后回到有效页", async ({ page }) => {
    const { drafts, messages, errors } = await workspace(page, "zh");
    await body(page).fill("Original");
    await saveDraft(page);
    const { id } = drafts.writes[0];
    const first = drafts.records.get(id)!;
    for (let i = 1; i <= 20; i++) {
      const key = randomUUID();
      drafts.records.set(key, {
        ...first, id: key, sendKey: randomUUID(), updatedAt: new Date(Date.parse(first.updatedAt) + i).toISOString(),
      });
    }
    await tab(page).click();
    const rows = list(page).getByRole("listitem");
    await expect(rows).toHaveCount(20);
    await expect(open(page, id)).toHaveCount(0);
    await list(page).getByRole("button", { name: "下一页" }).click();
    await expect(rows).toHaveCount(1);
    await remove(page, id).click();
    await page.getByRole("dialog").getByRole("button", { name: "确认操作" }).click();
    await expect(rows).toHaveCount(20);
    await expect(list(page)).toContainText("共 20 条");
    expect(drafts.deletes).toEqual([{ id, revision: 1 }]);
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("失效附件阻止发送，移除后允许继续保存同一封草稿", async ({ page }) => {
    const { drafts, messages, errors } = await workspace(page, "zh");
    await to(page).fill("invoice@example.invalid");
    await subject(page).fill("Quotation");
    await body(page).fill("Attachment check");
    const attachmentId = await addAttachment(page);
    await saveDraft(page);
    const { id } = drafts.writes[0];
    drafts.records.get(id)!.unavailableAttachmentIds = [attachmentId];
    await tab(page).click();
    await open(page, id).click();
    await expect(page.getByTestId("mail-draft-attachment-expired")).toBeVisible();
    const send = editor(page).getByRole("button", { name: "发送邮件", exact: true });
    await expect(send).toBeDisabled();
    await editor(page).getByRole("button", { name: "移除附件 quote.txt" }).click();
    await expect(page.getByTestId("mail-draft-attachment-expired")).toHaveCount(0);
    await expect(send).toBeEnabled();
    await saveDraft(page);
    expect(drafts.writes[1]).toMatchObject({ id, revision: 1, composer: { attachmentIds: [], attachments: [] } });
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });
}
