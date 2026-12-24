import { expect, test, type Page } from "@playwright/test";
import type { MailLeadLinkItem, MailLeadBatchAction } from "@/lib/mail/lead-link-types";
import { chooseSelectOption } from "../e2e/helpers/select-control";
import { compileSalesLeadScreen } from "./helpers/compile-sales-lead-screen";

let screen: Awaited<ReturnType<typeof compileSalesLeadScreen>>;
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  screen = await compileSalesLeadScreen(info.outputPath("fixture"), "mail-lead-links-screen.tsx");
});

function receipt(
  id: number,
  status: MailLeadLinkItem["status"],
  recipientKind: MailLeadLinkItem["recipientKind"] = "cc",
  subject = "Arctic order",
): MailLeadLinkItem {
  const assignmentId = "00000000-0000-4000-9000-" + String(id).padStart(12, "0");
  const recipient = "lead" + id + "@example.invalid";
  return {
    receiptId: String(id),
    revision: String(20 + id),
    refCode: "TEST-" + id,
    recipientKind,
    subject,
    recipient,
    sender: "Sales A",
    isOwn: true,
    status,
    sentAt: "2026-12-23T10:10:00Z",
    candidates:
      status === "duplicate" || status === "ignored"
        ? []
        : [
            {
              assignmentId,
              name: "Lead " + id,
              email: recipient,
              claimedAt: "2026-12-22T10:00:00Z",
              endedAt: null,
            },
          ],
  };
}

const tab = (page: Page, status: string) => page.getByTestId("mail-link-status-" + status);
const row = (page: Page, id: number) => page.getByTestId("mail-link-row-" + id);
const select = (page: Page, id: number | "all") => page.getByTestId("mail-link-select-" + id);
const action = (page: Page, kind: MailLeadBatchAction) => page.getByTestId("mail-link-batch-" + kind);
const panel = (page: Page) => page.getByTestId("mail-lead-links");
const rows = (page: Page) => panel(page).getByRole("article");
const expand = (page: Page) =>
  panel(page)
    .getByRole("button", { name: /^(查看关联|Review links)$/ })
    .click();

// 接口只返回独立的合成快照。写请求完整保留供断言，后续 GET 由用例指定新状态。
async function openPanel(
  page: Page,
  items: MailLeadLinkItem[],
  locale = "zh",
  role: "salesman" | "manager" | "administrator" = "salesman",
) {
  const state = {
    items,
    reads: 0,
    writeStatus: 200,
    writes: [] as unknown[],
    errors: [] as string[],
    afterWrite: () => ({ ok: true }) as Record<string, unknown>,
  };
  page.on("console", (event) => {
    if (event.type() === "error") state.errors.push(event.text());
  });
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === "http://localhost") {
      if (url.pathname === "/screen")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><main id="screen"></main><script src="/app.js"></script>',
        });
      if (url.pathname === "/app.js")
        return route.fulfill({ contentType: "application/javascript", body: screen.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: screen.css });
      if (url.pathname === "/api/mail/lead-links") {
        if (req.method() === "GET") {
          state.reads++;
          return route.fulfill({ json: { items: state.items } });
        }
        if (req.method() === "POST") {
          state.writes.push(req.postDataJSON());
          return route.fulfill({ status: state.writeStatus, json: state.afterWrite() });
        }
      }
    }
    state.errors.push(url.pathname);
    return route.abort("blockedbyclient");
  });
  await page.goto("http://localhost/screen?locale=" + locale + "&role=" + role);
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  if (role !== "administrator") await expand(page);
  return state;
}

async function confirmBatch(page: Page, kind: MailLeadBatchAction, count: number) {
  const confirmNames = {
    ignore: /^(确认忽略|Confirm ignore)$/,
    restore: /^(确认恢复|Confirm restore)$/,
  };
  const dialog = page.getByRole("dialog");
  await action(page, kind).click();
  await expect(dialog.getByRole("heading")).toContainText(String(count));
  await expect(dialog.getByRole("listitem")).toHaveCount(count);
  await dialog.getByRole("button", { name: confirmNames[kind] }).click();
  await expect(dialog).toHaveCount(0);
}

for (const locale of ["zh", "en"]) {
  for (const width of [390, 1440]) {
    test("分类、收件类型和搜索共同限定跨页全选 " + locale + " " + width, async ({ page }, info) => {
      test.setTimeout(35_000);
      await page.setViewportSize({ width, height: 920 });
      const kind = width === 390 ? "restore" : "ignore";
      const status = kind === "restore" ? "ignored" : "unmatched";
      const targets = Array.from({ length: 7 }, (_, i) => receipt(i + 1, status));
      const excluded = [
        receipt(8, status, "cc", "Other order"),
        receipt(9, status, "bcc"),
        receipt(10, status, "to"),
        { ...receipt(11, status), isOwn: false },
        receipt(12, "ambiguous"),
        receipt(13, kind === "restore" ? "unmatched" : "ignored"),
        receipt(15, "duplicate"),
      ];
      const state = await openPanel(
        page,
        [...targets, ...excluded],
        locale,
        locale === "zh" ? "salesman" : "manager",
      );
      await tab(page, status).click();
      await select(page, 1).check();
      await panel(page).getByRole("searchbox").fill("ARCTIC");
      await expect(select(page, 1)).not.toBeChecked();
      const type = panel(page).getByRole("combobox", { name: /^(收件类型|Recipient type)$/ });
      await chooseSelectOption(type, { value: "bcc" });
      await expect(rows(page)).toHaveCount(1);
      await expect(row(page, 9)).toBeVisible();
      await chooseSelectOption(type, { value: "cc" });
      await expect(rows(page)).toHaveCount(5);
      await select(page, "all").check();
      await expect(page.getByTestId("mail-link-selected-count")).toContainText("7");
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("filtered.png"), animations: "disabled" });
      await panel(page)
        .getByRole("button", { name: /^(下一页|Next)$/ })
        .click();
      await expect(rows(page)).toHaveCount(2);
      await expect(select(page, 6)).toBeChecked();
      await expect(select(page, 7)).toBeChecked();
      await action(page, kind).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("listitem")).toHaveCount(7);
      await expect(dialog).toContainText("lead7@example.invalid");
      await expect(dialog).not.toContainText("lead8@example.invalid");
      await expect(dialog).not.toContainText("lead11@example.invalid");
      await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("confirmation.png"), animations: "disabled" });
      await dialog.getByRole("button", { name: /^(取消|暂不操作|Not now|Cancel)$/ }).click();
      expect(state.writes).toEqual([]);
      // 第七条版本已变化，跳过后须按最新快照刷新，不能沿用旧选择。
      state.afterWrite = () => {
        state.items = [{ ...targets[6], revision: "90" }, ...excluded];
        return { ok: true, applied: 6, skipped: 1 };
      };
      await confirmBatch(page, kind, 7);
      await expect(page.getByTestId("mail-link-batch-result")).toContainText(/6.*1/);
      await expect(rows(page)).toHaveCount(1);
      await expect(select(page, 7)).not.toBeChecked();
      expect(state.reads).toBeGreaterThanOrEqual(2);
      expect(state.writes).toEqual([
        {
          action: kind,
          items: targets.map((item) => ({
            receiptId: item.receiptId,
            revision: item.revision,
            assignmentId: null,
          })),
        },
      ]);
      expect(state.errors).toEqual([]);
    });
  }
}

test("管理员首次挂载及刷新后均不显示面板、不读取关联信息", async ({ page }) => {
  const state = await openPanel(page, [receipt(1, "unmatched")], "zh", "administrator");
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await expect(panel(page)).toHaveCount(0);
  expect(state.reads).toBe(0);
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test("按分类忽略、刷新再恢复未匹配发件，重复记录只能查看", async ({ page }) => {
  const unchanged = [
    receipt(2, "ambiguous"),
    { ...receipt(3, "ignored"), isOwn: false },
    receipt(4, "duplicate"),
  ];
  const state = await openPanel(page, [receipt(1, "unmatched"), ...unchanged]);
  await expect(row(page, 4)).toHaveCount(0);
  for (const [key, id] of [
    ["ambiguous", 2],
    ["duplicate", 4],
  ] as const) {
    await tab(page, key).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, id)).toBeVisible();
  }
  await expect(row(page, 4).locator("input,button,[role=combobox]")).toHaveCount(0);
  await expect(select(page, "all")).toHaveCount(0);
  await tab(page, "unmatched").click();
  await select(page, 1).check();
  await panel(page).getByRole("button", { name: "刷新未关联发件" }).click();
  await expect(select(page, 1)).not.toBeChecked();
  await select(page, 1).check();
  state.afterWrite = () => {
    state.items = [{ ...receipt(1, "ignored"), revision: "22", candidates: [] }, ...unchanged];
    return { ok: true, applied: 1, skipped: 0 };
  };
  await confirmBatch(page, "ignore", 1);
  await expect(row(page, 1)).toHaveCount(0);
  await page.reload();
  await expand(page);
  await expect(row(page, 1)).toHaveCount(0);
  await tab(page, "ignored").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 3)).toHaveCount(0);
  await select(page, 1).check();
  state.afterWrite = () => {
    state.items = [{ ...receipt(1, "unmatched"), revision: "23" }, ...unchanged];
    return { ok: true, applied: 1, skipped: 0 };
  };
  await confirmBatch(page, "restore", 1);
  await expect(row(page, 1)).toHaveCount(0);
  await tab(page, "unmatched").click();
  await expect(row(page, 1)).toBeVisible();
  expect(state.writes).toEqual([
    { action: "ignore", items: [{ receiptId: "1", revision: "21", assignmentId: null }] },
    { action: "restore", items: [{ receiptId: "1", revision: "22", assignmentId: null }] },
  ]);
  expect(state.errors).toEqual([]);
});

for (const locale of ["zh", "en"]) {
  for (const width of [390, 1440]) {
    const role = width === 390 ? "salesman" : "manager";
    test(role + " 主动选定本人的线索，取消后直接关联并重读 " + locale + " " + width, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 920 });
      const own = receipt(1, width === 390 ? "unmatched" : "ambiguous");
      if (own.status === "ambiguous") own.candidates.push(receipt(7, "unmatched").candidates[0]);
      const selected = own.candidates[own.candidates.length - 1];
      const state = await openPanel(
        page,
        [own, { ...receipt(2, "unmatched"), isOwn: false }, { ...receipt(3, "duplicate"), isOwn: false }],
        locale,
        role,
      );
      await expect(rows(page)).toHaveCount(1);
      await expect(row(page, 2)).toHaveCount(0);
      await expect(tab(page, "duplicate")).toContainText("0");
      await expect(tab(page, "pending")).toHaveCount(0);
      await expect(tab(page, "rejected")).toHaveCount(0);
      await expect(panel(page)).not.toContainText(
        /提交关联|批准关联|驳回申请|Request link|Approve link|Reject request/,
      );
      const link = page.getByTestId("mail-link-direct-1");
      await expect(link).toBeDisabled();
      await chooseSelectOption(row(page, 1).getByRole("combobox"), { value: selected.assignmentId });
      await expect(link).toBeEnabled();
      await link.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(own.subject);
      await expect(dialog).toContainText(own.recipient);
      await expect(dialog).toContainText(own.sender);
      await expect(dialog).toContainText(selected.name);
      await expect(dialog).toContainText("18:10");
      await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("direct-link.png"), animations: "disabled" });
      await dialog.getByRole("button", { name: /^(取消|Cancel)$/ }).click();
      await expect(dialog).toHaveCount(0);
      expect(state.writes).toEqual([]);
      state.afterWrite = () => {
        state.items = [receipt(4, "duplicate")];
        return { ok: true };
      };
      await link.click();
      await dialog.getByRole("button", { name: /^(确认关联|Confirm link)$/ }).click();
      await expect(row(page, 1)).toHaveCount(0);
      await expect(tab(page, "duplicate")).toContainText("1");
      await expect(panel(page).getByRole("status")).toContainText(/邮件已关联|linked/i);
      expect(state.reads).toBeGreaterThanOrEqual(2);
      expect(state.writes).toEqual([
        { action: "link", receiptId: "1", revision: "21", assignmentId: selected.assignmentId },
      ]);
      await page.reload();
      await expand(page);
      await tab(page, "duplicate").click();
      await expect(row(page, 4)).toBeVisible();
      expect(state.errors).toEqual([]);
    });
  }
}

test("单条关联未获成功回执时先重读当前认领，不复用旧选择或自动重试", async ({ page }) => {
  const own = receipt(1, "unmatched");
  const state = await openPanel(page, [own]);
  const link = page.getByTestId("mail-link-direct-1");
  await chooseSelectOption(row(page, 1).getByRole("combobox"), { value: own.candidates[0].assignmentId });
  state.afterWrite = () => {
    state.items = [{ ...own, revision: "88", candidates: receipt(7, "unmatched").candidates }];
    return { ok: false };
  };
  await link.click();
  await page.getByRole("dialog").getByRole("button", { name: "确认关联" }).click();
  await expect(panel(page)).toContainText("未能确认操作结果");
  await expect.poll(() => state.reads).toBe(2);
  await expect(panel(page).getByRole("button", { name: "刷新未关联发件" })).toBeEnabled();
  await expect(link).toBeDisabled();
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

for (const status of [403, 409]) {
  test(`确认时会话转交或认领失效，${status} 后移除失效记录且不自动重试`, async ({ page }) => {
    const own = receipt(1, "unmatched");
    const state = await openPanel(page, [own]);
    await chooseSelectOption(row(page, 1).getByRole("combobox"), { value: own.candidates[0].assignmentId });
    await page.getByTestId("mail-link-direct-1").click();
    state.writeStatus = status;
    state.afterWrite = () => {
      state.items = [{ ...own, isOwn: false }, receipt(2, "unmatched")];
      const code = status === 403 ? "mail_link_denied" : "mail_link_stale";
      return { code, error: "关联状态或归属已变化，请刷新后核对。" };
    };
    await page.getByRole("dialog").getByRole("button", { name: "确认关联" }).click();
    await expect(panel(page)).toContainText("本次操作未生效");
    await expect(row(page, 2)).toBeVisible();
    await expect(panel(page)).not.toContainText(own.recipient);
    expect(state.reads).toBe(2);
    expect(state.writes).toHaveLength(1);
    const expected = new RegExp("Failed to load resource: .*" + status);
    expect(state.errors.filter((message) => !expected.test(message))).toEqual([]);
  });
}

test("全选最多 100 条，回执数量不符时先重新读取且不自动补发", async ({ page }) => {
  const items = Array.from({ length: 101 }, (_, i) => receipt(i + 1, "unmatched"));
  const state = await openPanel(page, items);
  await tab(page, "unmatched").click();
  await select(page, "all").check();
  await expect(page.getByTestId("mail-link-selected-count")).toContainText(/100.*101/);
  state.afterWrite = () => {
    state.items = [items[100]];
    return { ok: true, applied: 99, skipped: 0 };
  };
  await confirmBatch(page, "ignore", 100);
  await expect(row(page, 101)).toBeVisible();
  await expect(panel(page)).toContainText("未能确认操作结果");
  await expect(page.getByTestId("mail-link-batch-result")).toHaveCount(0);
  expect(state.writes).toEqual([
    {
      action: "ignore",
      items: items.slice(0, 100).map(({ receiptId, revision }) => ({
        receiptId,
        revision,
        assignmentId: null,
      })),
    },
  ]);
  expect(state.errors).toEqual([]);
});
