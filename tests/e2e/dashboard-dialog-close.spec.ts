import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs } from "./helpers/auth";

// Playwright 常规 click 会等控件停止移动。记录挂载瞬间的位置，才能发现首击落空。
async function clickOriginalCenter(page: Page, trigger: Locator, selector: string) {
  const firstCenter = page.evaluate((selector) => new Promise<{ x: number; y: number }>((resolve) => {
    const observer = new MutationObserver(() => {
      const button = document.querySelector(selector);
      if (!button) return;
      observer.disconnect();
      const rect = button.getBoundingClientRect();
      resolve({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }), selector);
  await trigger.click();
  const button = page.locator(selector);
  const { x, y } = await firstCenter;
  await expect(button.locator("xpath=ancestor::*[@role='dialog' or self::section][1]"))
    .toHaveCSS("opacity", "1");
  expect(await button.evaluate((node, point) =>
    node.contains(document.elementFromPoint(point.x, point.y)), { x, y })).toBe(true);
  await page.mouse.click(x, y);
  await expect(button).toHaveCount(0);
}

for (const width of [1440, 390]) {
  test(`工作台弹窗首帧关闭位置稳定，关闭后可立即重开 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await loginAs(page, "administrator");
    await page.goto("/admin/company-expenses");
    const trigger = page.getByRole("button", { name: "新增费用", exact: true });
    const dialog = page.getByRole("dialog", { name: "新增费用" });
    await clickOriginalCenter(page, trigger, '[role="dialog"] button[aria-label="关闭弹窗"]');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog.getByRole("button", { name: "关闭弹窗" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    const assistant = page.getByTestId("ai-assistant-launcher");
    await clickOriginalCenter(page, assistant, 'section[aria-label] button[aria-label^="关闭PT5"]');
    await expect(assistant).toHaveAttribute("aria-expanded", "false");
    await expect(assistant).toBeFocused();
    const bell = page.getByRole("button", { name: "查看公告" });
    for (let i = 0; i < 2; i++) {
      await bell.click();
      await page.getByRole("dialog").getByRole("button", { name: "关闭弹窗" }).click();
      await expect(bell).toBeFocused();
    }
  });
}
