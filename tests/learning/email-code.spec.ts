import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { executeLearningSql } from "../../scripts/learning/local-fixture-session.mjs";
import {
  cleanupRecoveryMail,
  ownRecoveryMessages,
  readRecoveryMail,
  requireLocalAuthMailbox,
} from "./auth-mail-fixture.mjs";

test.use({ learningRole: "client" });
test.beforeEach(async ({ context }) => {
  await requireLocalAuthMailbox();
  await context.addCookies([
    { name: "bs-locale", value: "zh", url: "http://localhost:3000" },
  ]);
});

async function register(page: Page, email: string, password: string) {
  await page.goto("/register");
  const next = page.getByRole("button", { name: "下一步" });
  await next.click();
  await page.locator('[name="username"]').fill("邮箱验证测试");
  await page.locator('[name="email"]').fill(email);
  await next.click();
  await page.locator('[name="password"]').fill(password);
  await page.locator('[name="terms"]').check();
  await page.getByRole("button", { name: "立即注册" }).click();
}

test("注册确认真实邮件、验证成功进入客户工作台", async ({
  page,
  learningUser,
}) => {
  const email = `learning-${randomUUID()}@example.invalid`;
  const lookup = () =>
    executeLearningSql(`select id from auth.users where email='${email}';`);
  try {
    await register(page, email, `Test!7${randomUUID()}`);
    await expect(page.locator('[name="code"]')).toBeVisible();
    const actor = { email, id: lookup() };
    await expect
      .poll(async () => (await ownRecoveryMessages(actor)).length)
      .toBe(1);
    const { code } = await readRecoveryMail(actor);
    await page.locator('[name="code"]').fill(code);
    await page.getByRole("button", { name: "验证并继续" }).click();
    await expect(page).toHaveURL(/\/client\/home$/);
    await page.reload();
    await expect(page).toHaveURL(/\/client\/home$/);
    expect(
      executeLearningSql(
        `select email_confirmed_at is not null from auth.users where id='${actor.id}';`,
      ),
    ).toBe("t");
  } finally {
    const id = lookup();
    if (/^[0-9a-f-]{36}$/.test(id)) {
      await cleanupRecoveryMail({ email, id });
      executeLearningSql(
        `delete from public.wholesale_customers where registered_user_id='${id}' and created_by_user_id='${id}';`,
      );
      expect(
        (await learningUser.client.auth.admin.deleteUser(id)).error,
      ).toBeNull();
    }
  }
});

test("注册返回会话时直接进入工作台", async ({ page, learningUser }) => {
  // 本地启用邮箱确认，用专属账号的真实会话模拟关闭确认时的 signup 成功响应。
  await page.route("**/auth/v1/signup**", async (route) => {
    const session = await route.fetch({
      url: "http://127.0.0.1:48021/auth/v1/token?grant_type=password",
      postData: { email: learningUser.email, password: learningUser.password },
    });
    expect(session.ok()).toBe(true);
    await route.fulfill({ response: session });
  });
  await register(page, learningUser.email, learningUser.password);
  await expect(page).toHaveURL(/\/client\/home$/);
});

test("公开找回密码：错误、过期、重发、跨用途、跨邮箱及新密码登录", async ({
  page,
  learningUser: actor,
}) => {
  test.setTimeout(120000);
  const submit = page.locator('form button[type="submit"]');
  await page.goto("/forgot-password");
  await page.locator('[name="email"]').fill(actor.email);
  try {
    await submit.click();
    await expect(page.locator('[name="code"]')).toBeVisible();
    await expect
      .poll(async () => (await ownRecoveryMessages(actor)).length)
      .toBe(1);
    const first = await readRecoveryMail(actor);
    async function rejected(email: string, type: string, token: string) {
      const response = await page.request.post("/auth/email-code", {
        headers: { origin: "http://localhost:3000" },
        data: { email, type, token },
      });
      expect(response.status()).toBe(400);
    }
    await rejected(actor.email, "signup", first.code);
    await rejected(
      `learning-${randomUUID()}@example.invalid`,
      "recovery",
      first.code,
    );
    await page
      .locator('[name="code"]')
      .fill(first.code === "00000000" ? "11111111" : "00000000");
    await submit.click();
    await expect(
      page.locator('[data-slot="feedback-notice"][role="alert"]'),
    ).toContainText("验证码有误");
    executeLearningSql(
      `update auth.users set recovery_sent_at=now()-interval '2 hours' where id='${actor.id}';`,
    );
    await rejected(actor.email, "recovery", first.code);
    await cleanupRecoveryMail(actor);
    const resend = page.getByRole("button", {
      name: "重新发送验证码",
      exact: true,
    });
    await resend.click({ timeout: 70000 });
    await expect
      .poll(async () => (await ownRecoveryMessages(actor)).length)
      .toBe(1);
    const { code } = await readRecoveryMail(actor);
    await page.locator('[name="code"]').fill(code);
    await submit.click();
    await expect(page.locator('[name="confirmPassword"]')).toBeVisible();
    const password = `Updated!7${randomUUID()}`;
    await page.locator('[name="password"]').fill(password);
    await page.locator('[name="confirmPassword"]').fill(password);
    await submit.click();
    await expect(page).toHaveURL(/passwordReset=1/);
    await page.locator('[name="email"]').fill(actor.email);
    await page.locator('[name="password"]').fill(password);
    await submit.click();
    await expect(page).toHaveURL(/\/client\/home$/);
  } finally {
    await cleanupRecoveryMail(actor);
  }
});

test("旧恢复链接在有效期内仍可打开密码表单", async ({
  page,
  learningUser: actor,
}) => {
  const { data, error } = await actor.client.auth.admin.generateLink({
    email: actor.email,
    type: "recovery",
  });
  expect(error).toBeNull();
  if (!data.properties?.hashed_token) throw new Error("缺少本地恢复凭证");
  await page.goto(
    "/auth/confirm?type=recovery&token_hash=" +
      encodeURIComponent(data.properties.hashed_token),
  );
  await expect(page.locator('[name="confirmPassword"]')).toBeVisible();
});

test("未注册邮箱也显示相同填码页和重发倒计时", async ({ page }) => {
  await page.goto("/forgot-password");
  const email = `learning-${randomUUID()}@example.invalid`;
  await page.locator('[name="email"]').fill(email);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('[name="code"]')).toBeVisible();
  await expect(
    page.getByRole("button", { name: /秒后可重新发送/ }),
  ).toBeDisabled();
});
