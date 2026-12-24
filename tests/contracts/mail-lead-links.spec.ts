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
    selectedAssignmentId: status === "pending" ? assignmentId : null,
    candidates:
      status === "duplicate"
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
async function openPanel(page: Page, items: MailLeadLinkItem[], locale = "zh", admin = true) {
  const state = {
    items,
    reads: 0,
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
          return route.fulfill({ json: state.afterWrite() });
        }
      }
    }
    state.errors.push(url.pathname);
    return route.abort("blockedbyclient");
  });
  await page.goto("http://localhost/screen?locale=" + locale + (admin ? "&admin" : ""));
  await expand(page);
  return state;
}

async function confirmBatch(page: Page, kind: MailLeadBatchAction, count: number) {
  const confirmNames = {
    approve: /^(确认批准|Confirm approval)$/,
    reject: /^(确认驳回|Confirm rejection)$/,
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
      const kind = width === 390 ? "reject" : "approve";
      const targets = Array.from({ length: 7 }, (_, i) => receipt(i + 1, "pending"));
      const excluded = [
        receipt(8, "pending", "cc", "Other order"),
        receipt(9, "pending", "bcc"),
        receipt(10, "pending", "to"),
        receipt(11, "unmatched"),
        receipt(12, "ambiguous"),
        receipt(13, "rejected"),
        receipt(14, "ignored"),
        receipt(15, "duplicate"),
      ];
      const state = await openPanel(page, [...targets, ...excluded], locale);
      await tab(page, "pending").click();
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
      await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("confirmation.png"), animations: "disabled" });
      await dialog.getByRole("button", { name: /^(取消|暂不操作|Not now|Cancel)$/ }).click();
      expect(state.writes).toEqual([]);
      // 第七条被别的管理员处理，最新快照仍须显示已变化的申请。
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
            assignmentId: item.selectedAssignmentId,
          })),
        },
      ]);
      expect(state.errors).toEqual([]);
    });
  }
}

test("失效的认领不能批准，刷新清空勾选，仍可批量驳回", async ({ page }) => {
  const invalid = { ...receipt(2, "pending"), candidates: [] };
  const state = await openPanel(page, [receipt(1, "pending"), invalid]);
  await tab(page, "pending").click();
  await expect(row(page, 2).getByRole("button", { name: "批准关联" })).toBeDisabled();
  await select(page, "all").check();
  await expect(action(page, "approve")).toBeDisabled();
  await expect(action(page, "reject")).toBeEnabled();
  await panel(page).getByRole("button", { name: "刷新未关联发件" }).click();
  await expect(select(page, 2)).not.toBeChecked();
  await select(page, 2).check();
  state.afterWrite = () => {
    state.items = [receipt(1, "pending")];
    return { ok: true, applied: 1, skipped: 0 };
  };
  await confirmBatch(page, "reject", 1);
  await expect(row(page, 2)).toHaveCount(0);
  expect(state.writes).toEqual([
    {
      action: "reject",
      items: [{ receiptId: "2", revision: "22", assignmentId: invalid.selectedAssignmentId }],
    },
  ]);
  expect(state.errors).toEqual([]);
});

test("按分类忽略、刷新再恢复未匹配发件，重复记录只能查看", async ({ page }) => {
  const unchanged = [receipt(2, "ambiguous"), receipt(3, "rejected"), receipt(4, "duplicate")];
  const state = await openPanel(page, [receipt(1, "unmatched"), ...unchanged]);
  await expect(row(page, 4)).toHaveCount(0);
  for (const [key, id] of [
    ["ambiguous", 2],
    ["rejected", 3],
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

test("业务员只能提交自己的单条申请，不能批量处理", async ({ page }) => {
  const own = receipt(1, "unmatched");
  const state = await openPanel(
    page,
    [own, { ...receipt(2, "unmatched"), isOwn: false }, receipt(3, "ignored"), receipt(4, "duplicate")],
    "zh",
    false,
  );
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 2)).toHaveCount(0);
  await expect(
    panel(page).locator('[data-testid^="mail-link-select-"],[data-testid^="mail-link-batch-"]'),
  ).toHaveCount(0);
  state.afterWrite = () => {
    state.items = [receipt(1, "pending")];
    return { ok: true };
  };
  const assignmentId = own.candidates[0].assignmentId;
  await chooseSelectOption(row(page, 1).getByRole("combobox"), { value: assignmentId });
  await row(page, 1).getByRole("button", { name: "提交关联" }).click();
  await expect(row(page, 1)).toContainText("待审核");
  expect(state.writes).toEqual([{ action: "submit", receiptId: "1", revision: "21", assignmentId }]);
  expect(state.errors).toEqual([]);
});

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
