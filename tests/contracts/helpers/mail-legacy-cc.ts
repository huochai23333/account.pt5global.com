import { expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import type { OutboundMessageInput } from "@/lib/mail/mail-types";

const legacyCc = "legacy@example.invalid";
const privateRecipient = "private@example.invalid";

export async function restoreLegacyCcDraft(page: Page, viewer: string, text: string, name: string) {
  const composer = page.getByTestId("mail-composer");
  const bcc = composer.getByPlaceholder(/^(密送邮箱|Bcc addresses)$/);
  const toggleBcc = composer.locator("summary", { hasText: /添加密送|Add Bcc/ });
  await toggleBcc.click();
  await bcc.fill(privateRecipient);
  await composer.locator("textarea").fill(text);
  const key = "pt5:mail-draft:" + viewer;
  const stored = await page.evaluate((key) => sessionStorage.getItem(key), key);
  const legacy = JSON.parse(stored!);
  expect(legacy.composer.body).toBe(text);
  expect(stored).not.toContain(name);
  // 模拟移除抄送入口前已保存的草稿，隐藏的旧地址不能跟随正文发出。
  legacy.composer.cc = legacyCc;
  await page.evaluate(([key, raw]) => sessionStorage.setItem(key, raw), [key, JSON.stringify(legacy)]);
  await page.reload();
  await expect(composer.locator("textarea")).toHaveValue(text);
  await expect(composer.getByText(/^(抄送|Cc)$/i)).toHaveCount(0);
  if (!(await bcc.isVisible())) await toggleBcc.click();
  await expect(bcc).toHaveValue(privateRecipient);
  await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), key)).not.toContain(legacyCc);
}

export async function checkPendingCcDraft(
  page: Page,
  viewer: string,
  messages: OutboundMessageInput[],
  found: boolean,
) {
  const originalKey = "00000000-0000-4000-9000-000000000009";
  const draftKey = "pt5:mail-draft:" + viewer;
  const intentKey = "pt5:pending-mail-send:" + viewer;
  const draft = {
    mode: "new",
    to: "buyer@example.invalid",
    cc: legacyCc,
    bcc: privateRecipient,
    subject: "Pending message",
    body: "Please confirm.",
    attachments: [],
    attachmentIds: [],
  };
  // 与旧版编辑器发件字段及顺序一致。恢复后删除抄送会使新草稿指纹改变。
  const previous = {
    to: [draft.to],
    cc: [draft.cc],
    bcc: [draft.bcc],
    subject: draft.subject,
    textBody: draft.body,
    htmlBody: "",
    attachmentIds: [],
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(previous)).digest("hex");
  const intent = { key: originalKey, fingerprint, jobId: null };
  await page.evaluate(
    ({ draftKey, draft, intentKey, intent }) => {
      sessionStorage.setItem(draftKey, JSON.stringify({ composer: draft, threadId: null }));
      sessionStorage.setItem(intentKey, JSON.stringify(intent));
    },
    { draftKey, draft, intentKey, intent },
  );

  const queries: string[] = [];
  let statusReads = 0;
  await page.route(/^http:\/\/localhost\/api\/mail\/outbound\?/, async (route) => {
    const key = new URL(route.request().url()).searchParams.get("key");
    queries.push(key ?? "");
    // 错误和缺失字段都不能作为任务不存在的依据。第三次才返回明确的查询结果。
    if (queries.length === 1) return route.fulfill({ status: 409, json: { error: "Retry lookup" } });
    if (queries.length === 2) return route.fulfill({ json: {} });
    return route.fulfill({ json: { jobId: key === originalKey && found ? "existing" : null } });
  });
  await page.route("http://localhost/api/mail/outbound/existing", async (route) => {
    statusReads++;
    return route.fulfill({ json: { status: "sent", lastError: null } });
  });
  const composer = page.getByTestId("mail-composer");
  const body = composer.locator("textarea");
  const check = composer.getByRole("button", { name: "继续核对发送结果" });
  const send = composer.getByRole("button", { name: "发送邮件", exact: true });
  const readIntent = () => page.evaluate((key) => sessionStorage.getItem(key), intentKey);
  for (let refresh = 0; refresh < 2; refresh++) {
    await page.reload();
    await expect(body).toHaveValue(draft.body);
    await expect(check).toBeEnabled();
    await expect
      .poll(() => page.evaluate((key) => sessionStorage.getItem(key), draftKey))
      .not.toContain(legacyCc);
    expect(await readIntent()).not.toContain(legacyCc);
    expect(queries).toEqual([]);
  }
  for (const attempt of [1, 2]) {
    await check.click();
    await expect.poll(() => queries.length).toBe(attempt);
    await expect(check).toBeEnabled();
    await expect(body).toHaveValue(draft.body);
    expect(JSON.parse((await readIntent())!).key).toBe(originalKey);
    expect(messages).toEqual([]);
  }
  await check.click();
  await expect(send).toBeVisible();
  expect(queries).toEqual([originalKey, originalKey, originalKey]);
  expect(await readIntent()).toBeNull();
  expect(messages).toEqual([]);
  if (found) {
    expect(statusReads).toBe(1);
    await expect(body).toHaveValue("");
    await expect(send).toBeDisabled();
    return;
  }
  expect(statusReads).toBe(0);
  await expect(send).toBeEnabled();
  await expect(page.getByText(/没有找到原发送任务/).first()).toBeVisible();
  await expect(body).toHaveValue(draft.body);
  await send.click();
  await expect(body).toHaveValue("");
  expect(messages).toHaveLength(1);
  expect(queries).toHaveLength(4);
  expect(queries[3]).not.toBe(originalKey);
  expect(messages[0]).toMatchObject({
    idempotencyKey: queries[3],
    to: [draft.to],
    bcc: [privateRecipient],
    textBody: draft.body,
  });
  expect(messages[0].cc ?? []).toEqual([]);
  expect(JSON.stringify(messages)).not.toContain(legacyCc);
}
