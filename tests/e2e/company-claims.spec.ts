import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { loginAs, setTestLocale } from "./helpers/auth";
import { getRegressionAccount } from "./helpers/accounts";
import {
  getLocalSupabaseAdminClient,
  readLocalEnvValue,
} from "./helpers/local-supabase-admin";
import { chooseSelectOption } from "./helpers/select-control";
import { fillDateControl } from "./helpers/date-control";

for (const role of ["administrator", "finance"] as const) {
  test(
    role + " can reimburse self and another employee",
    async ({ page, baseURL }) => {
      test.setTimeout(120000);
      const db = getLocalSupabaseAdminClient();
      if (
        !db ||
        !baseURL ||
        !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)
      )
        throw new Error("Local test required");
      const width = role === "finance" ? 390 : 1440;
      await page.setViewportSize({ width, height: 900 });
      const account = await loginAs(page, role);
      const path = account.workspacePath + "/company-expenses";
      await page.goto(path);
      const user = async (email: string) => {
        const { data, error } = await db
          .from("user_profiles")
          .select("user_id,name")
          .eq("email", email)
          .single();
        expect(error).toBeNull();
        return data!;
      };
      const actor = await user(account.email);
      const other = await user(getRegressionAccount("operator").email);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const dialog = page.getByRole("dialog");
      const table = () => db.from("operator_reimbursements");
      for (const owner of [actor, other]) {
        const title = "Claim " + randomUUID();
        const record = () =>
          table()
            .select("*")
            .eq("content", title)
            .eq("created_by_user_id", actor.user_id);
        const batch = () =>
          table()
            .select("id")
            .eq("operator_user_id", owner.user_id)
            .eq("reimbursement_period_start", "2021-02-25")
            .eq("status", "unreimbursed");
        expect((await batch()).data).toEqual([]);
        try {
          await button("新增报销").click();
          if (owner !== actor) {
            await dialog.getByLabel("搜索员工").fill(owner.name);
            await chooseSelectOption(dialog.getByLabel("报销人"), {
              value: owner.user_id,
            });
          }
          await fillDateControl(dialog.getByLabel("费用日期"), "2021-03-24");
          await dialog.getByLabel("报销金额").fill("12.34");
          await dialog.getByLabel("报销内容").fill(title);
          await dialog.getByRole("button", { name: "保存记录" }).click();
          await expect(page.getByText("报销记录已保存。")).toBeVisible();
          const row = (await record().single()).data;
          expect(row).toMatchObject({
            operator_user_id: owner.user_id,
            created_by_user_id: actor.user_id,
            amount: 12.34,
            status: "unreimbursed",
            reimbursement_period_start: "2021-02-25",
          });
          await page.reload();
          const card = page.locator("article").filter({ hasText: title });
          await expect(card).toContainText("待报销");
          await expect(card).toContainText(actor.name);
          await expect(card).toContainText(owner.name);
          const search = page.getByPlaceholder("搜索费用名称、收款方或备注");
          await search.fill(title);
          const metrics = page.locator('[data-slot="metric-card"]');
          await expect(metrics).toHaveCount(1);
          await expect(metrics).toContainText(["待报销"]);
          await expect(metrics).toContainText(["¥12.34"]);
          const month = page.getByRole("combobox", { name: "所属月份" });
          await chooseSelectOption(month, { value: "2021-03" });
          await expect(
            metrics.filter({ hasText: "公司费用总额" }),
          ).toContainText("¥0.00");
          await expect(metrics.filter({ hasText: "待报销" })).toContainText(
            "¥12.34",
          );
          await button("确认报销").click();
          await chooseSelectOption(dialog.getByLabel("报销人"), {
            value: owner.user_id,
          });
          await chooseSelectOption(dialog.getByLabel("报销周期"), {
            value: "2021-02-25",
          });
          await expect(dialog).toContainText(title);
          expect((await batch()).data).toEqual([{ id: row.id }]);
          await dialog.getByRole("button", { name: "确认报销" }).click();
          await expect(page.getByText("已确认报销。")).toBeVisible();
          await expect(
            metrics.filter({ hasText: "公司费用总额" }),
          ).toContainText("¥12.34");
          await expect(metrics.filter({ hasText: "待报销" })).toContainText(
            "¥0.00",
          );
          await chooseSelectOption(month, { value: "all" });
          await expect(metrics).toHaveCount(0);
          await page.reload();
          await expect(card).toContainText("已报销");
          await expect(card.getByRole("button")).toHaveCount(0);
          expect((await record().single()).data).toMatchObject({
            id: row.id,
            status: "reimbursed",
            reimbursed_by_user_id: actor.user_id,
          });
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
        } finally {
          const cleanup = await table()
            .delete()
            .eq("content", title)
            .eq("created_by_user_id", actor.user_id);
          expect(cleanup.error).toBeNull();
          expect((await record()).data).toEqual([]);
        }
      }
      await setTestLocale(page, "en");
      await page.reload();
      await expect(button("Add claim")).toBeVisible();
      await button("Add claim").click();
      await expect(dialog.getByLabel("Description")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    },
  );
}
test("operator has no claim access", async ({ page }) => {
  const account = await loginAs(page, "operator");
  await expect(page.locator('a[href*="reimbursements"]')).toHaveCount(0);
  const url = readLocalEnvValue("NEXT_PUBLIC_SUPABASE_URL")!;
  if (!getLocalSupabaseAdminClient()) throw new Error("Local only");
  const db = createClient(
    url,
    readLocalEnvValue("NEXT_PUBLIC_SUPABASE_ANON_KEY")!,
    { auth: { persistSession: false } },
  );
  const { error } = await db.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  expect(error).toBeNull();
  expect((await db.rpc("company_expense_ledger")).error?.code).toBe("42501");
  expect(
    (await db.from("operator_reimbursements").select("id")).error?.code,
  ).toBe("42501");
  await page.goto("/operator/reimbursements");
  await expect(page.getByRole("button", { name: "新增报销" })).toHaveCount(0);
});

test("batch changes roll back and confirmed entries stay immutable", async () => {
  const admin = getLocalSupabaseAdminClient();
  if (!admin) throw new Error("Local only");
  const db = createClient(
    readLocalEnvValue("NEXT_PUBLIC_SUPABASE_URL")!,
    readLocalEnvValue("NEXT_PUBLIC_SUPABASE_ANON_KEY")!,
    { auth: { persistSession: false } },
  );
  const account = getRegressionAccount("finance");
  const session = await db.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  expect(session.error).toBeNull();
  const p_employee = session.data.user!.id;
  const p_period = "2020-03-25";
  const p_ids = [randomUUID(), randomUUID(), randomUUID()];
  const table = () => admin.from("operator_reimbursements");
  expect(
    (
      await table()
        .select("id")
        .eq("operator_user_id", p_employee)
        .eq("reimbursement_period_start", p_period)
    ).data,
  ).toEqual([]);
  try {
    for (const p_id of p_ids) {
      const args = {
        p_id,
        p_employee,
        p_date: p_period,
        p_content: p_id,
        p_amount: 2.55,
      };
      for (let i = 0; i < 2; i++)
        expect((await db.rpc("create_company_claim", args)).data).toBe(p_id);
    }
    const batch = {
      p_employee,
      p_period,
      p_ids: p_ids.slice(0, 2),
      p_total: 5.1,
    };
    expect(
      (await db.rpc("confirm_company_claims", batch)).error?.message,
    ).toContain("batch changed");
    expect(
      (await table().select("id").in("id", p_ids).eq("status", "unreimbursed"))
        .data,
    ).toHaveLength(3);
    expect(
      (await db.rpc("delete_company_claim", { p_id: p_ids[2] })).data,
    ).toBe(p_ids[2]);
    const results = await Promise.all([
      db.rpc("confirm_company_claims", batch),
      db.rpc("confirm_company_claims", batch),
    ]);
    expect(
      results.filter((r) => r.data?.count === 2 && r.data.total === 5.1),
    ).toHaveLength(1);
    expect(
      results.filter((r) => r.error?.message === "batch changed"),
    ).toHaveLength(1);
    expect(
      (await db.rpc("delete_company_claim", { p_id: p_ids[0] })).error,
    ).toBeTruthy();
    expect(
      (
        await db
          .from("operator_reimbursements")
          .update({ amount: 3 })
          .eq("id", p_ids[0])
      ).error?.code,
    ).toBe("42501");
    expect(
      (
        await table()
          .select("id")
          .in("id", p_ids)
          .eq("status", "reimbursed")
          .eq("amount", 2.55)
      ).data,
    ).toHaveLength(2);
  } finally {
    expect(
      (
        await table()
          .delete()
          .in("id", p_ids)
          .eq("created_by_user_id", p_employee)
      ).error,
    ).toBeNull();
    expect((await table().select("id").in("id", p_ids)).data).toEqual([]);
  }
});
