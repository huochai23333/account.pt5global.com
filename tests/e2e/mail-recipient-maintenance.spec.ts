import { expect, test, type Page } from "@playwright/test";

import {
  createBlindIndex,
  encryptMailValue,
} from "../../lib/mail/mail-security";
import type { MailThreadDetail } from "../../lib/mail/mail-types";
import { getRegressionAccount } from "./helpers/accounts";
import { setTestLocale } from "./helpers/auth";
import { getMailAdmin } from "./helpers/mail-fixture-admin";
import { insertMailFixtureRecords } from "./helpers/mail-fixture-records";
import { resetIntegratedMailFixture } from "./helpers/mail-fixtures";
import { seedUnknownMailThread } from "./helpers/mail-fixture-scenarios";
import {
  CONTENT_KEY,
  HASH_SECRET,
  MAILBOX_ID,
  SALESMAN_ID,
  THREAD_ID,
} from "./helpers/mail-fixture-identity";
import { readLocalEnvValue } from "./helpers/local-supabase-admin";

const FIRST_UNKNOWN_THREAD = "84000000-0000-4000-8000-000000000001";
const SECOND_UNKNOWN_THREAD = "84000001-0000-4000-8000-000000000002";

test.beforeEach(async () => {
  await resetIntegratedMailFixture();
});

async function loginAdministrator(page: Page) {
  const account = getRegressionAccount("administrator");
  await setTestLocale(page, "zh");
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('input[name="email"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const acknowledge = page.getByRole("button", { name: "我知道了" });
  if (await acknowledge.isVisible().catch(() => false))
    await acknowledge.click();
}

async function callMaintenance(page: Page, data: Record<string, string>) {
  const taskSecret = readLocalEnvValue("MAIL_TASK_SECRET");
  if (!taskSecret) throw new Error("本地邮件后台任务密钥未配置。");
  return page.request.post("/api/mail/tasks/recipient-maintenance", {
    headers: { authorization: `Bearer ${taskSecret}` },
    data,
  });
}

test("已删除的出站抄送不会被历史回填恢复，同会话其他邮件仍保留抄送", async ({
  page,
}) => {
  const db = getMailAdmin();
  const removed = "83000000-0000-4000-8000-000000000003";
  const retained = "83000000-0000-4000-8000-000000000004";
  const to = "buyer@example.com";
  const cc = "copy@fixture.invalid";
  const bcc = "private@fixture.invalid";
  const encrypt = (value: string) => encryptMailValue(value, CONTENT_KEY);
  // 两封历史邮件的三个地址完全相同，验证删除只作用于指定消息。
  const originals = [removed, retained].map((id) => ({
    id,
    mailbox_id: MAILBOX_ID,
    thread_id: THREAD_ID,
    provider_message_id: `historical-copy-${id}`,
    direction: "outbound",
    actor_user_id: SALESMAN_ID,
    from_enc: encrypt("PT5 Sales <chinapt5@gmail.com>"),
    to_enc: encrypt(JSON.stringify([to])),
    cc_enc: encrypt(JSON.stringify([cc])),
    bcc_enc: encrypt(JSON.stringify([bcc])),
    subject_enc: encrypt("Historical message"),
    text_body_enc: encrypt("Historical content"),
    html_body_enc: encrypt("<p>Historical content</p>"),
    raw_headers_enc: encrypt("{}"),
    occurred_at: new Date(Date.now() - 120_000).toISOString(),
  }));
  await insertMailFixtureRecords(db, "mail_messages", originals);
  await insertMailFixtureRecords(
    db,
    "mail_audit_events",
    {
      actor_type: "system",
      entity_type: "mail_message",
      entity_id: removed,
      event_type: "mail_message_cc_removed",
      details: {},
    },
    "entity_id",
  );

  await loginAdministrator(page);
  const checkThread = async () => {
    const response = await page.request.get(`/api/mail/threads/${THREAD_ID}`);
    expect(response.ok()).toBe(true);
    const { messages } = (await response.json()) as MailThreadDetail;
    for (const id of [removed, retained]) {
      expect(messages.find((message) => message.id === id)).toMatchObject({
        direction: "outbound",
        to: [to],
        cc: id === removed ? [] : [cc],
        bcc: [bcc],
      });
    }
  };
  await checkThread();
  for (let pass = 0; pass < 2; pass++) {
    const response = await callMaintenance(page, { action: "prepare" });
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({ status: "prepared" });
    const receipts = await db
      .from("mail_outbound_recipients")
      .select("message_id,recipient_kind,email_hash")
      .in("message_id", [removed, retained]);
    expect(receipts.error).toBeNull();
    expect(receipts.data).toHaveLength(5);
    for (const id of [removed, retained]) {
      const expected = id === removed ? { to, bcc } : { to, cc, bcc };
      for (const [kind, address] of Object.entries(expected)) {
        expect(receipts.data).toContainEqual({
          message_id: id,
          recipient_kind: kind,
          email_hash: createBlindIndex(address, HASH_SECRET),
        });
      }
    }
    await checkThread();
  }

  // 抑制回填与展示不能通过改写原出站存档实现。
  const archived = await db
    .from("mail_messages")
    .select("id,to_enc,cc_enc,bcc_enc")
    .in("id", [removed, retained])
    .order("id");
  expect(archived.error).toBeNull();
  expect(archived.data).toEqual(
    originals.map(({ id, to_enc, cc_enc, bcc_enc }) => ({
      id,
      to_enc,
      cc_enc,
      bcc_enc,
    })),
  );
});

test("历史回填后只删除陌生会话，并对部分失败给出最终凭证", async ({ page }) => {
  await seedUnknownMailThread({
    threadId: FIRST_UNKNOWN_THREAD,
    messageId: "85000000-0000-4000-8000-000000000001",
    providerThreadId: "unknown-history-first",
  });
  await seedUnknownMailThread({
    threadId: SECOND_UNKNOWN_THREAD,
    messageId: "85000001-0000-4000-8000-000000000002",
    providerThreadId: "unknown-history-second",
    blockDeletion: true,
  });

  await loginAdministrator(page);
  await page.goto("/admin/mail");
  await expect(
    page.getByText("Unknown historical message").first(),
  ).toBeVisible();
  const denied = await page.request.post(
    "/api/mail/tasks/recipient-maintenance",
    { data: { action: "prepare" } },
  );
  expect(denied.status()).toBe(401);

  const preparedResponse = await callMaintenance(page, { action: "prepare" });
  expect(preparedResponse.ok()).toBe(true);
  const prepared = (await preparedResponse.json()) as {
    status: string;
    backfill: { scannedMessages: number; recipientRows: number };
    preview: {
      candidateThreadIds: string[];
      candidateCount: number;
      confirmationToken: string;
    };
  };
  expect(prepared.status).toBe("prepared");
  expect(prepared.backfill.scannedMessages).toBeGreaterThanOrEqual(1);
  expect(prepared.preview.candidateThreadIds).toEqual([
    FIRST_UNKNOWN_THREAD,
    SECOND_UNKNOWN_THREAD,
  ]);
  expect(prepared.preview.candidateThreadIds).not.toContain(THREAD_ID);

  const staleResponse = await callMaintenance(page, {
    action: "purge",
    confirmationToken: "wrong-preview",
  });
  expect(staleResponse.status()).toBe(500);
  const { count: unchangedCount } = await getMailAdmin()
    .from("mail_threads")
    .select("id", { count: "exact", head: true })
    .in("id", [FIRST_UNKNOWN_THREAD, SECOND_UNKNOWN_THREAD]);
  expect(unchangedCount).toBe(2);

  const purgeResponse = await callMaintenance(page, {
    action: "purge",
    confirmationToken: prepared.preview.confirmationToken,
  });
  expect(purgeResponse.ok()).toBe(true);
  const purge = (await purgeResponse.json()) as {
    status: string;
    deleted: Array<{ threadId: string; auditId: number }>;
    failed: Array<{ threadId: string; error: string }>;
  };
  expect(purge.status).toBe("partial_failed");
  expect(purge.deleted.map((item) => item.threadId)).toEqual([
    FIRST_UNKNOWN_THREAD,
  ]);
  expect(purge.failed.map((item) => item.threadId)).toEqual([
    SECOND_UNKNOWN_THREAD,
  ]);

  const { data: survivingThreads } = await getMailAdmin()
    .from("mail_threads")
    .select("id")
    .in("id", [THREAD_ID, FIRST_UNKNOWN_THREAD, SECOND_UNKNOWN_THREAD])
    .order("id");
  expect(survivingThreads?.map((thread) => thread.id)).toEqual([
    THREAD_ID,
    SECOND_UNKNOWN_THREAD,
  ]);
  const { data: audit } = await getMailAdmin()
    .from("mail_audit_events")
    .select("id,event_type,details")
    .eq("entity_id", FIRST_UNKNOWN_THREAD)
    .single();
  expect(audit?.event_type).toBe("mail_unknown_thread_deleted");
  expect(JSON.stringify(audit)).not.toContain(
    "This content must be deleted locally",
  );
  await page.reload();
  await expect(page.getByText("Unknown historical message")).toHaveCount(1);
});
