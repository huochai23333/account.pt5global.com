import {
  openNewDocument as openNew,
  readPersonalDocument as readDocument,
  expectDocumentContains as saved,
} from "./helpers/company-template-documents";
import { cleanupTemplateDocumentFixtures } from "../test-support/template-document-fixture-cleanup";
import { openItemMenu, confirmDeletion } from "./helpers/document-explorer";
import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { loginAs } from "./helpers/auth";
import {
  requireLocalAdminClient,
  expectNoPageOverflow,
  fillQuotationRow,
  clickStableTemplateButton,
  expectTemplatePng,
  templatePng,
  templatePngUrl,
} from "./helpers/company-template-actions";
// 操作从真实页面发起，独立管理客户端只读取最终凭证和清理精确的测试编号。
test.use({ video: "off" });

test("个人报价文档完整保存、恢复、管理和隔离", async ({ page, browser }) => {
  test.setTimeout(180000);
  const admin = requireLocalAdminClient();
  const ids: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const frameworkWarnings: string[] = [];
  page.on("console", (message) => {
    if (
      ["warning", "error"].includes(message.type()) &&
      /hydration|hydrated|React.*error|Server Component|Invalid hook/i.test(
        message.text(),
      )
    )
      frameworkWarnings.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, "salesman");
  try {
    const id = await openNew(page, ids);
    const frame = page.frameLocator("iframe");
    await frame.locator("#client").fill("Document E2E Client");
    await frame.locator("#qDate").fill("2026-09-15");
    await frame.locator("#quoter").fill("Document E2E Sales");
    await frame.locator("#lhMail").fill("sales@example.com");
    await fillQuotationRow(frame, 0);
    await clickStableTemplateButton(page, frame, "+ Add product");
    await expect(frame.locator("tr.prow")).toHaveCount(2);
    await fillQuotationRow(frame, 1);
    await clickStableTemplateButton(page, frame, "+ Add destination");
    await frame.getByRole("button", { name: "New empty table" }).click();
    await frame.getByLabel("New destination").fill("DE");
    await frame.getByRole("button", { name: "Create destination" }).click();
    await frame.locator(".f-dest").nth(1).fill("DE");
    await frame.locator(".f-qno").first().fill("MANUAL-NUMBER");
    await frame.locator("#incPay").check();
    await frame.locator("#pmtRef").fill("MANUAL-REF");
    await clickStableTemplateButton(page, frame, "+ Add payment route");
    await frame.locator("#customRoutes .ttl").fill("Personal bank");
    await frame
      .locator("#customRoutes .row input")
      .nth(0)
      .fill("Account label");
    await frame
      .locator("#customRoutes .row input")
      .nth(1)
      .fill("Account value");
    await frame.locator(".f-imgurl").first().fill("");
    await frame.locator(".photo").first().dblclick();
    await frame.locator("#photoFileInput").setInputFiles({
      name: "document.png",
      mimeType: "image/png",
      buffer: templatePng,
    });
    await expect(frame.locator(".f-imgdata").first()).toHaveValue(
      /^data:image\/png;base64,/,
    );
    // 浏览器中派发包含文件的粘贴事件，验证实际模板的粘贴处理与异步文件读取；不调用模板的图片写入函数。
    await frame.locator(".f-imgurl").nth(1).fill("");
    await frame
      .locator("tr.prow").nth(1)
      .locator(".photo").first()
      .evaluate((element, base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([bytes], "pasted.png", { type: "image/png" }),
        );
        element.dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            clipboardData: transfer,
          }),
        );
      }, templatePng.toString("base64"));
    await expect(frame.locator(".f-imgdata").nth(1)).toHaveValue(
      /^data:image\/png;base64,/,
    );
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await saved(page, id, "Account value");
    const before = await readDocument(id);
    expect(before.revision).toBeGreaterThan(1);
    expect(before.template_version_id).toBe(
      "a3200000-0000-4000-8000-000000000003",
    );
    expect(before.state.pages).toHaveLength(2);
    expect(before.state.pages[0].rows).toHaveLength(2);
    await page.reload();
    await expect(frame.locator("#client")).toHaveValue("Document E2E Client");
    await expect(frame.locator("#qDate")).toHaveValue("2026-09-15");
    await expect(frame.locator(".f-qno").first()).toHaveValue("MANUAL-NUMBER");
    await expect(frame.locator("#pmtRef")).toHaveValue("MANUAL-REF");
    await expect(frame.locator("#customRoutes .ttl")).toHaveValue(
      "Personal bank",
    );
    await expect(frame.locator("tr.prow")).toHaveCount(3);
    // 文件上传和剪贴板粘贴分别恢复到原商品行，不能只检查隐藏字段。
    for (const index of [0, 1]) {
      const row = frame.locator("tr.prow").nth(index);
      await expect(row.locator(".f-imgdata")).toHaveValue(templatePngUrl);
      await expectTemplatePng(row.locator(".photo img"));
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({
      path: "output/company-template-documents-desktop.png",
    });
    await page.getByRole("button", { name: "重命名", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("文档名称").fill("Document E2E renamed");
    await dialog.getByRole("button", { name: "确认", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Document E2E renamed" }),
    ).toBeVisible();
    expect((await readDocument(id)).name).toBe("Document E2E renamed");
    await expect(
      page.getByRole("status").filter({ hasText: /^已保存$/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "另存为", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("文件名").fill("Document E2E copy");
    await expect(dialog.locator("[data-save-as-content]")).toHaveAttribute(
      "aria-busy",
      "false",
    );
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(id + "$"));
    const copyId = page.url().split("/").pop()!;
    ids.push(copyId);
    await expect(frame.locator("#client")).toHaveValue("Document E2E Client");
    expect((await readDocument(copyId)).state).toEqual(
      (await readDocument(id)).state,
    );
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      await loginAs(otherPage, "administrator");
      await otherPage.goto(
        `/admin/documents?user=55555555-5555-4555-8555-555555555555&folder=${before.folder_id}`,
      );
      await expect(
        otherPage.getByText("Document E2E renamed", { exact: true }),
      ).toBeVisible();
      expect(
        (
          await otherPage.request.get(
            `/api/company-template-documents/${id}/content?loadToken=11111111-1111-4111-8111-111111111111`,
          )
        ).status(),
      ).toBe(200);
    } finally {
      // 权限断言失败时也关闭临时上下文，外层 finally 继续回收数据。
      await other.close();
    }
    await page.getByRole("button", { name: "返回所在文件夹" }).click();
    await page
      .getByRole("textbox", { name: "搜索资料" })
      .fill("Document E2E copy");
    await page.getByRole("button", { name: "搜索资料", exact: true }).click();
    await expect(
      page.locator(`[data-template-document="${copyId}"]`),
    ).toBeVisible();
    await openItemMenu(
      page,
      page.locator(`[data-template-document="${copyId}"]`),
      "删除",
    );
    await confirmDeletion(page);
    await expect
      .poll(async () => {
        const { count } = await admin
          .from("company_template_documents")
          .select("id", { count: "exact", head: true })
          .eq("id", copyId);
        return count;
      })
      .toBe(0);
    await page.reload();
    await expect(
      page.locator(`[data-template-document="${copyId}"]`),
    ).toHaveCount(0);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expectNoPageOverflow(page);
    }
    await page.screenshot({
      path: "output/company-template-documents-mobile.png",
    });
    expect(errors).toEqual([]);
    expect(frameworkWarnings).toEqual([]);
    await expect(
      page.locator("nextjs-portal [data-nextjs-dialog]"),
    ).toHaveCount(0);
    // 交付凭证只保留编号、修订与哈希，不导出填写内容或登录资料。
    writeFileSync(
      "output/company-template-document-business-evidence.json",
      JSON.stringify(
        {
          document: {
            id,
            revision: before.revision,
            state_sha256: before.state_sha256,
            template_version_id: before.template_version_id,
          },
          copy: { id: copyId, deleted_count: 0, reload_absent: true },
          rename: { id, name: "Document E2E renamed" },
          viewports: [320, 360, 390],
          pageErrors: errors,
          frameworkWarnings,
        },
        null,
        2,
      ),
    );
  } finally {
    await cleanupTemplateDocumentFixtures(admin, ids);
  }
});
