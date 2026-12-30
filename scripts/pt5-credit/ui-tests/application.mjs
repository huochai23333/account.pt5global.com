import { expect } from "@playwright/test";
import assert from "node:assert/strict";

export const button = (root, name) =>
  root.getByRole("button", { name, exact: true });
const proof = {
  name: "synthetic.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  ),
};

export async function application(s, submit = false) {
  const { page, capture } = s;
  await button(page, /申请开通授信|Apply for credit/i).click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("checkbox").first().waitFor();
  await expect(modal.locator('input[name="full_name"]')).toHaveAccessibleName(
    /^(姓名|Name)\s*\*?$/,
  );
  await capture("application");
  if (!submit) return;
  for (const line of ["starter", "stock", "earned"]) {
    await modal
      .locator('label:has([name="lines"][value="' + line + '"])')
      .click();
  }
  for (const [name, value] of Object.entries({
    business_address: "Synthetic Street 8",
    full_name: "Demo Owner",
    id_number: "SYNTHETIC-999",
    ownership: "100",
    phone: "+12025550183",
    address: "Synthetic Street 11",
  })) {
    await modal.locator('input[name="' + name + '"]').fill(value);
  }
  await expect(modal.locator('input[name="email"]')).toHaveValue(
    /@example\.invalid$/,
  );
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  }).format(new Date());
  for (const [i, value] of ["1990-08-01", today].entries()) {
    const date = modal
      .locator('input[inputmode="numeric"][type="text"]')
      .nth(i);
    await date.fill(value);
    await date.press("Tab");
    await expect(
      modal.locator(i ? '[name="proof_date"]' : '[name="birth_date"]'),
    ).toHaveValue(value);
  }
  for (const choice of ["relationship", "terms", "guarantee"]) {
    await modal
      .locator('label:has([name="' + choice + '"])')
      .first()
      .click();
  }
  for (const picker of await modal.locator('input[type="file"]').all())
    await picker.setInputFiles(proof);
  // Try to sign before any pen stroke. The UI must refuse and stay open.
  const send = button(modal, /签署并提交|Sign and submit/i);
  await send.click();
  await expect(
    modal.getByText(/请补全资料|Complete all details/i),
  ).toBeVisible();
  const canvas = modal.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert(box?.width > 100);
  await page.mouse.move(box.x + 32, box.y + 35);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 80, { steps: 7 });
  await page.mouse.move(box.x + 120, box.y + 15, { steps: 7 });
  await page.mouse.up();
  await capture("signed");
  await send.click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
}

export async function approveApplication(s) {
  const { page, capture } = s;
  await button(page, /审核申请|Review application/i).click();
  const modal = page.getByRole("dialog");
  const approve = button(modal, /批准所选类型|Approve selected lines/i);
  await expect(approve).toBeDisabled();
  await modal
    .getByRole("textbox", { name: /店铺|Verified PT5 store/i })
    .fill("Synthetic Store");
  await expect(approve).toBeEnabled();
  await capture("review");
  await approve.click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
}
