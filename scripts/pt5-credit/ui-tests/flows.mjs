import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { button, application } from "./application.mjs";
import { adminDetail } from "./landing.mjs";

const drawLabel = /^订单用信|^Order credit/;
const applicationLabel = /^申请与资料|^Open facility/;
const invoiceLabel = /^账单与还款|^Invoices/;
export async function tab(page, which = "applications") {
  const label = {
    applications: applicationLabel,
    draws: drawLabel,
    invoices: invoiceLabel,
  }[which];
  await page.getByRole("button", { name: label }).first().click();
}

export async function opened(b, db, options, which) {
  const s = await b.open(db, options);
  if (options.role === "administrator") await adminDetail(s.page);
  await tab(s.page, which);
  return s;
}

export async function threshold(b, db) {
  const s = await opened(b, db, { role: "client7", lang: "en", width: 390 });
  await application(s);
  await expect(
    s.page.locator('input[name="lines"][value="starter"]'),
  ).toBeDisabled();
  await s.finish();
}

export async function recovery(b, db) {
  const s = await b.open(db, {
    role: "administrator",
    width: 1440,
    lang: "en",
    fail: true,
  });
  await expect(
    s.page.getByText(/Credit records are unavailable/),
  ).toBeVisible();
  await s.capture("read-error", false);
  await button(s.page, /^Refresh$/).click();
  const search = s.page.getByRole("searchbox");
  await search.fill("no-synthetic-record");
  await expect(s.page.getByText("No matching customers")).toBeVisible();
  await s.capture("empty", false);
  await search.fill("Credit Test 7");
  await adminDetail(s.page, 7);
  await expect(
    s.page.getByRole("heading", { name: "Credit Test 7" }),
  ).toBeVisible();
  await s.capture("customer-search", false);
  await s.finish();
}

export async function documents(b, db) {
  const s = await opened(b, db, { role: "other", lang: "en", width: 390 });
  const { page } = s;
  await button(page, /View signed documents/i).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Demo Owner", { exact: true })).toBeVisible();
  await expect(button(dialog, /Approve selected lines/i)).toHaveCount(0);
  const downloaded = page.waitForEvent("download");
  await button(dialog, /Identity document/i).click();
  const file = await downloaded;
  assert.match(file.suggestedFilename(), /identity\.png$/);
  assert.equal(await file.failure(), null);
  await s.capture("shared-read");
  assert.equal(
    db.inspect(
      "select count(*) from credit_private.access_events where event='download' and actor::text like '%000000000003'",
    ),
    "1",
  );
  await s.finish();
}

// Exercise the native thumb. Range tracks have platform-specific padding, so
// compare the two controls rather than requiring a precise pixel-to-cent ratio.
async function dragThumb(page, slider, field, touch) {
  await slider.press("Home");
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  assert(box && box.width > 40);
  const x = box.x + 8;
  const y = box.y + box.height / 2;
  const end = box.x + 0.65 * box.width;
  if (touch) {
    // Playwright's Touchscreen API only has tap. Use Chromium's native touch
    // events on the same emulated mobile viewport for an actual drag.
    const session = await page.context().newCDPSession(page);
    const move = (type, at) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: at == null ? [] : [{ x: at, y }],
      });
    try {
      await move("touchStart", x);
      for (let i = 1; i <= 6; i++)
        await move("touchMove", x + ((end - x) * i) / 6);
      await move("touchEnd");
    } finally {
      await session.detach();
    }
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(end, y, { steps: 6 });
    await page.mouse.up();
  }
  const max = Number(await slider.getAttribute("max"));
  const amount = Number(await slider.inputValue());
  assert(amount > max * 0.4 && amount < max * 0.9, "Credit thumb did not move");
  assert.equal(Number(await field.inputValue()), amount);
  assert.equal(Number(amount.toFixed(2)), amount);
}

export async function request(b, db, inventory) {
  const view = inventory ? "inventory" : "wholesale";
  const s = await b.open(db, {
    view,
    lang: inventory ? "zh" : "en",
    width: inventory ? 390 : 1440,
  });
  const { page } = s;
  await button(page, /申请使用额度|Apply credit/i).click();
  const modal = page.getByRole("dialog");
  const fields = modal.locator(
    'input[inputmode="decimal"]:not([type="range"])',
  );
  const sliders = modal.getByRole("slider");
  await expect(fields).toHaveCount(inventory ? 3 : 2);
  await expect(sliders).toHaveCount(inventory ? 3 : 2);
  const send = button(modal, /提交申请|Submit request/i);
  const amounts = inventory ? [60, 120, 120] : [160, 120];
  for (let i = 0; i < amounts.length; i++) {
    const field = fields.nth(i),
      slider = sliders.nth(i);
    await expect(slider).toHaveAttribute("min", "0");
    await expect(slider).toHaveAttribute("step", "0.01");
    await field.fill("12.34");
    await expect(slider).toHaveValue("12.34");
    await slider.press("ArrowRight");
    await expect(field).toHaveValue("12.35");
    await slider.press("ArrowLeft");
    await expect(field).toHaveValue("12.34");
    await slider.press("Home");
    assert.equal(Number(await field.inputValue()), 0);
  }
  await expect(send).toBeDisabled();
  await dragThumb(page, sliders.first(), fields.first(), inventory);
  await s.capture(inventory ? "touch-slider" : "mouse-slider", false);
  if (inventory) {
    // Without inventory credit this order can be financed above 50%. Adding
    // that line is possible again only when the combined amount drops below 50%.
    await fields.first().fill("150");
    await fields.last().fill("200");
    await expect(sliders.nth(1)).toHaveAttribute("max", "0");
    await expect(send).toBeEnabled();
    await fields.last().fill("120");
    await fields.first().fill("60.01");
    await expect(sliders.nth(1)).toHaveAttribute("max", "119.99");
    await fields.nth(1).fill("120");
    await expect(send).toBeDisabled();
  }
  // A cent left on the first line increases the last slider's cap by a cent.
  await fields.first().fill((amounts[0] - 0.01).toFixed(2));
  await expect(sliders.last()).toHaveAttribute("max", "120.01");
  await sliders.last().press("End");
  await expect(fields.last()).toHaveValue("120.01");
  await sliders.last().press("ArrowLeft");
  assert.equal(Number(await fields.last().inputValue()), 120);
  await sliders.first().press("End");
  assert.equal(Number(await fields.first().inputValue()), amounts[0]);
  await fields.last().fill("120.01");
  await expect(fields.last()).toHaveValue("120.01");
  await expect(send).toBeDisabled();
  await fields.last().fill("119.99");
  await sliders.last().press("ArrowRight");
  for (const [i, amount] of amounts.entries()) {
    assert.equal(Number(await fields.nth(i).inputValue()), amount);
    assert.equal(Number(await sliders.nth(i).inputValue()), amount);
  }
  await expect(send).toBeEnabled();
  await s.capture("request");
  await send.click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
  await page.reload();
  await expect(page.getByText(/待审预留|Reserved/i)).toContainText(
    inventory ? "300.00" : "280.00",
  );
  await s.capture("reserved");
  const saved = db.inspect(
    "select requested from credit_private.draws where status='pending' and kind='" +
      view +
      "'",
  );
  assert.deepEqual(JSON.parse(saved), {
    starter: amounts[0],
    stock: inventory ? 120 : 0,
    earned: 120,
  });
  await s.finish();
}

export async function restrictions(b, db) {
  for (const role of ["other", "salesman"]) {
    const s = await opened(b, db, { role, lang: "zh", width: 390 }, "draws");
    await expect(s.page.getByText("TEST-I-2", { exact: true })).toBeVisible();
    await expect(button(s.page, /审批用信/)).toHaveCount(0);
    await s.capture("no-approval", false);
    if (role === "salesman") {
      await expect(s.page.getByText(applicationLabel)).toHaveCount(0);
      await expect(s.page.getByText(/人工调整净额/)).toHaveCount(0);
    }
    await s.finish();
  }
}

export async function reviewRequest(b, db, inventory) {
  const s = await opened(
    b,
    db,
    {
      role: inventory ? "finance" : "administrator",
      lang: inventory ? "en" : "zh",
      width: inventory ? 390 : 1440,
    },
    "draws",
  );
  const { page } = s;
  const kind = inventory ? "inventory" : "wholesale";
  await button(page, /审批用信|Review request/i).click();
  const modal = page.getByRole("dialog");
  if (inventory) {
    const field = modal.getByRole("spinbutton").first();
    await field.fill("61");
    await expect(button(modal, /^Approve$/)).toBeDisabled();
    await field.fill("40");
    await expect(modal.getByText("USD 320.00", { exact: true })).toBeVisible();
  }
  await s.capture("draw-approval");
  await button(
    modal,
    inventory ? /Approve partial amount/i : /^确认批准$/,
  ).click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
  await page.reload();
  if (!inventory) await adminDetail(page);
  await tab(page, "draws");
  const draw = page
    .getByRole("article")
    .filter({ hasText: inventory ? "TEST-I-2" : "TEST-W-2" });
  await expect(
    draw.getByText(inventory ? "USD 320.00" : "USD 0.00", { exact: true }),
  ).toBeVisible();
  await s.capture("approved-draw");
  assert.equal(
    db.inspect(
      "select count(*),sum(i.principal)::int from credit_private.invoices i join credit_private.draws d on d.id=i.draw_id where d.kind='" +
        kind +
        "' and d.status='approved'",
    ),
    inventory ? "3|280" : "2|280",
  );
  await s.finish();
}

export async function repay(b, db) {
  const s = await opened(
    b,
    db,
    { role: "manager", lang: "zh", width: 390 },
    "invoices",
  );
  const { page } = s;
  const repay = button(page, /^确认还款$/);
  await expect(repay).toHaveCount(1);
  await repay.click();
  const modal = page.getByRole("dialog");
  const amount = modal.getByRole("spinbutton");
  const confirm = button(modal, /确认.*到账|确认.*恢复额度/);
  await amount.fill("120.01");
  await expect(confirm).toBeDisabled();
  await amount.fill("25");
  await expect(confirm).toBeEnabled();
  await s.capture("repayment");
  await confirm.click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
  await page.reload();
  await tab(page, "invoices");
  await button(page, /账单详情/)
    .first()
    .click();
  await expect(
    page.getByText("USD 25.00", { exact: true }).first(),
  ).toBeVisible();
  await s.capture("reloaded");
  assert.equal(
    db.inspect(
      "select count(*),sum(principal)::int from credit_private.repayments",
    ),
    "1|25",
  );
  assert.equal(
    db.inspect(
      "select sum(principal-paid_principal)::int from credit_private.invoices",
    ),
    "255",
  );
  await s.finish();
}

export async function extend(b, db) {
  const s = await opened(
    b,
    db,
    { role: "client", lang: "en", width: 390 },
    "invoices",
  );
  await button(s.page, /Request extension/i)
    .first()
    .click();
  const modal = s.page.getByRole("dialog");
  const days = modal.getByRole("spinbutton");
  await days.fill("61");
  await expect(button(modal, /Submit request/i)).toBeDisabled();
  await days.fill("21");
  await s.capture("request-extension");
  await button(modal, /Submit request/i).click();
  await expect(modal).toHaveCount(0, { timeout: 12000 });
  assert.equal(
    db.inspect(
      "select count(*),max(requested_days) from credit_private.extensions where status='pending'",
    ),
    "1|21",
  );
  await s.finish();
  const r = await opened(
    b,
    db,
    { role: "finance", lang: "zh", width: 1440 },
    "invoices",
  );
  await button(r.page, /审批延期/).click();
  const dialog = r.page.getByRole("dialog");
  const approve = button(dialog, /批准延期/);
  await dialog.getByRole("spinbutton").fill("22");
  await expect(approve).toBeDisabled();
  await dialog.getByRole("spinbutton").fill("14");
  await r.capture("review-extension");
  await approve.click();
  await expect(dialog).toHaveCount(0, { timeout: 12000 });
  await r.page.reload();
  await tab(r.page, "invoices");
  await expect(r.page.getByText("已延期", { exact: true })).toBeVisible();
  assert.equal(
    db.inspect(
      "select count(*),max(approved_days) from credit_private.extensions where status='approved'",
    ),
    "1|14",
  );
  await r.finish();
}

export async function overlay(b, db, inventory) {
  const view = inventory ? "inventory" : "wholesale";
  const s = await b.open(db, {
    view,
    role: "client",
    lang: inventory ? "en" : "zh",
    width: inventory ? 1440 : 390,
  });
  const { page } = s;
  await expect(page.getByText(/Credit applied|已用授信/)).toContainText(
    "280.00",
  );
  await expect(page.getByText(/Self-pay|客户自付/)).toContainText(
    inventory ? "320.00" : "USD 0.00",
  );
  await expect(button(page, /申请使用额度|Apply credit/i)).toHaveCount(0);
  await s.capture("split");
  await s.finish();
}

export async function adjust(b, db) {
  const a = await b.open(db, { role: "administrator", lang: "en", width: 390 });
  await adminDetail(a.page);
  await button(a.page, /^Manage$/).click();
  const form = a.page.locator("form");
  await form.locator('input[inputmode="decimal"]').fill("310");
  const submit = button(form, /Adjust limit/);
  await expect(submit).toBeDisabled();
  await form.locator("textarea").fill("Synthetic adjustment");
  await submit.click();
  await expect(
    a.page.getByText("Synthetic adjustment", { exact: true }),
  ).toBeVisible();
  await a.capture("adjusted");
  assert.equal(
    db.inspect(
      "select count(*),sum(amount)::int from credit_private.adjustments where action='adjust'",
    ),
    "1|60",
  );
  await a.finish();
  const c = await opened(b, db, { lang: "zh", width: 1440 });
  await expect(
    c.page.getByText("USD 310.00", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    c.page.getByText(/人工调整净额|Synthetic adjustment|额度管理/),
  ).toHaveCount(0);
  await c.capture("adjustment-hidden");
  await c.finish();
}
