// 固定指纹确认原报价单输入；动态操作从页面发起，数据库状态和刷新字段共同组成保存凭证。
import { confirmDocumentFolder } from "./helpers/company-template-documents";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";
import { requireLocalAdminClient, fillPublishDialog, fillQuotationRow, sha256, clickStableTemplateButton, expectTemplatePng, templatePng, templatePngUrl } from "./helpers/company-template-actions";
import { expectDocumentContains, expectDocumentSaved, readPersonalDocument } from "./helpers/company-template-documents";
import { deleteTemplate, deleteTemplateDocument } from "./helpers/company-template-records";
test.use({ trace: "off", video: "off" });
test("老板未加接口的原报价单保存多目的地、动态产品、文件图片与手动字段，恢复后继续使用", async ({ page }) => {
  test.setTimeout(120000);
  const admin = requireLocalAdminClient(), marker = `Raw quotation ${randomUUID()}`;
  const exported = readFileSync("output/template-repair-quotation.html", "utf8");
  // 本地导出文件的HTML前缀必须符合固定原版指纹，发布前先核对输入，避免误用其他模板。
  const html = exported.slice(0, exported.indexOf("</html>") + 7) + "\n";
  expect(sha256(html)).toBe("12e2bafc38af8c59e2d8a1ab8025288abadfe76d4f57fb31b53afc7a988766a2");
  expect(html).not.toContain("PT5Template");
  let templateId = "", id = "";
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, "administrator");
  await page.addInitScript(() => window.addEventListener("message", event => { if (event.data?.type === "pt5.document.error")
    console.info("restore-reason:" + event.data.reason); }));
  page.on("console", message => { if (message.text().startsWith("restore-reason:"))
    console.log(message.text()); });
  try {
    await page.goto("/admin/company-templates");
    await page.getByRole("button", { name: "新建模板", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await fillPublishDialog(dialog, { html, name: marker, slug: `raw-quotation-${randomUUID()}` });
    await dialog.getByRole("button", { name: "上传并启用", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 30000 });
    const { data: template, error } = await admin.from("company_templates").select("id,current_version_id").eq("name", marker).single();
    if (error)
      throw error;
    templateId = template.id;
    await page.locator("article").filter({ hasText: marker }).getByRole("button", { name: "新建文档", exact: true }).click();
    await confirmDocumentFolder(page);
    await expect(page).toHaveURL(/\/documents\/templates\/[a-f0-9-]+$/);
    id = page.url().split("/").pop()!;
    await expectDocumentSaved(page);
    const frame = page.frameLocator("iframe");
    await frame.locator("#client").fill("Raw quotation restored");
    await frame.locator("#qDate").fill("2020-01-02");
    await fillQuotationRow(frame, 0);
    await clickStableTemplateButton(page, frame, "+ Add product");
    await fillQuotationRow(frame, 1);
    await clickStableTemplateButton(page, frame, "+ Add destination");
    await frame.getByRole("button", { name: "Copy table", exact: true }).click();
    await frame.getByLabel("New destination").fill("DE");
    await frame.getByRole("button", { name: "Create destination" }).click();
    await expect(frame.locator("tr.prow")).toHaveCount(4);
    await expect(frame.locator(".f-cny").nth(2)).toHaveValue(await frame.locator(".f-cny").first().inputValue());
    const productPages = frame.locator("#sheet .page");
    await productPages.nth(1).locator(".f-pdp").first().fill("Destination-specific ETA");
    await frame.getByRole("button", { name: "Select cells" }).click();
    await productPages.nth(1).locator("tr.prow").first().locator("td:has(.f-pdp)").click();
    await frame.getByRole("button", { name: "Cut", exact: true }).click();
    await productPages.first().locator("tr.prow").nth(1).locator("td:has(.f-kg)").click();
    await frame.getByRole("button", { name: "Paste", exact: true }).click();
    await frame.getByRole("button", { name: "Done", exact: true }).click();
    await expect(productPages.nth(1).locator(".f-pdp").first()).toHaveValue("");
    await expect(productPages.first().locator(".f-pdp").nth(1)).toHaveValue("Destination-specific ETA");
    await frame.locator(".f-imgurl").first().fill("");
    await frame.locator(".photo").first().dblclick();
    await frame.locator("#photoFileInput").setInputFiles({ name: "test.png", mimeType: "image/png", buffer: templatePng });
    await expectDocumentContains(page, id, "Raw quotation restored");
    // 验证当前字段确实保存了所选图片。打开选择器只是交互，不能作为保存成功的依据。
    await expect.poll(async () => {
      const { state } = await readPersonalDocument(id);
      return {
        stored: state.fields.some((field: { value: unknown }) => field.value === templatePngUrl),
        replaysPicker: state.actions.some((action: { kind: string }) => action.kind === "dblclick"),
      };
    }).toEqual({ stored: true, replaysPicker: false });
    const total = await frame.locator(".o-tot").first().innerText();
    expect(total).not.toBe("—");
    await page.reload();
    await expectDocumentSaved(page);
    await expect(frame.locator("tr.prow")).toHaveCount(4);
    await expect(productPages.first().locator(".f-pdp").nth(1)).toHaveValue("Destination-specific ETA");
    await expect(productPages.nth(1).locator(".f-pdp").first()).toHaveValue("");
    await expect(frame.locator("#client")).toHaveValue("Raw quotation restored");
    await expect(frame.locator("#qDate")).toHaveValue("2020-01-02");
    await expect(frame.locator(".o-tot").first()).toHaveText(total);
    await expect(frame.locator(".f-imgdata").first()).toHaveValue(templatePngUrl);
    await expectTemplatePng(frame.locator("tr.prow").first().locator(".photo img"));
    const products = productPages.first().locator("tr.prow");
    const first = products.first();
    const link2 = "https://example.test/second-view";
    await first.getByLabel("Product link 2").fill(link2);
    const secondImage = await first.locator(".pt5-photo-2").evaluate(async (element) => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 30;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#1554ad";
      context.fillRect(0, 0, 40, 30);
      const transfer = new DataTransfer();
      const image = await new Promise<Blob>((resolve) => canvas.toBlob(blob => resolve(blob!)));
      transfer.items.add(new File([image], "second.png", {type: "image/png"}));
      element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, clipboardData: transfer }));
      return canvas.toDataURL();
    });
    await expect(first.locator(".pt5-photo-2 img")).toHaveAttribute("src", secondImage);
    await first.getByRole("button", {name:"Copy row"}).click();
    await expect(products).toHaveCount(3);
    await products.nth(1).locator(".f-cny").fill("175");
    await expect(first.locator(".f-cny")).toHaveValue("100");
    await frame.locator(".f-cny").first().fill("200");
    await expect(frame.locator(".o-tot").first()).not.toHaveText(total);
    await clickStableTemplateButton(page, frame, "+ Add product");
    await expect(frame.locator("tr.prow")).toHaveCount(6);
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectDocumentSaved(page);
    const saved = await readPersonalDocument(id);
    await page.reload();
    await expectDocumentSaved(page);
    await expect(frame.locator(".f-cny").first()).toHaveValue("200");
    await expect(frame.locator("tr.prow")).toHaveCount(6);
    await expect(products.nth(1).locator(".f-cny")).toHaveValue("175");
    await expect(products.nth(2).locator(".f-pdp")).toHaveValue("Destination-specific ETA");
    for (const row of [first, products.nth(1)]) {
      await expect(row.getByLabel("Product link 2")).toHaveValue(link2);
      const images = row.locator(".pwrap img");
      await expect(images).toHaveCount(2);
      await expectTemplatePng(images.first());
      await expect(images.last()).toHaveAttribute("src", secondImage);
      expect(await images.evaluateAll(nodes => nodes.map(node => node.closest("a")?.href)))
        .toEqual(["https://example.com/product-1", link2]);
      await expect.poll(() => images.last().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(40);
    }
    const { data: version } = await admin.from("company_template_versions").select("html_content,html_sha256").eq("id", template.current_version_id).single();
    expect(version?.html_content).toBe(html);
    expect(version?.html_sha256).toBe(sha256(html));
    expect(errors).toEqual([]);
    // 使用本次文档编号保留独立凭证，重复路径明确失败，不覆盖历史证据。
    writeFileSync(`output/raw-quotation-saving-${id}-evidence.json`, JSON.stringify({ id, revision: saved.revision, hash: saved.state_sha256, originalHash: version?.html_sha256, errors }, null, 2), { flag: "wx" });
  }
  catch (cause) {
    if (id) {
      const expected = (await readPersonalDocument(id)).state;
      const iframe = page.frames().find(frame => frame.url().includes(`/api/company-template-documents/${id}/content`));
      const actual = await iframe?.evaluate(async () => (window as typeof window & {
        PT5Template: {
          exportState: () => unknown;
        };
      }).PT5Template.exportState());
      const paths: string[] = [];
      function compare(left: unknown, right: unknown, path: string) {
        if (JSON.stringify(left) === JSON.stringify(right))
          return;
        if (left && right && typeof left === "object" && typeof right === "object") {
          for (const key of new Set([...Object.keys(left), ...Object.keys(right)]))
            compare((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key], `${path}/${key}`);
        }
        else
          paths.push(path);
      }
      compare(expected, actual, "state");
      console.log(JSON.stringify({ restoreDifferences: paths.slice(0, 30) }));
    }
    throw cause;
  }
  finally {
    if (id)
      await deleteTemplateDocument(admin, id, templateId);
    if (templateId)
      await deleteTemplate(admin, templateId);
  }
});
