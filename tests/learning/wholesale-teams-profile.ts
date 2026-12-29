import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { TeamAction, TeamBoard } from "../../lib/wholesale-teams";
import { app, type Person, type TeamCase } from "./wholesale-teams-fixture";

export const adminPage = "/admin/wholesale/team";
export const endpoint = "/api/wholesale/teams";

export async function choose(page: Page, text: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(text);
  await dialog.getByRole("radio", { name: new RegExp(text) }).click();
}

export async function submit(page: Page) {
  const save = page.getByTestId("team-submit");
  await expect(save).toBeEnabled();
  const [request] = await Promise.all([
    page.waitForRequest(r => r.method() === "POST" && r.url() === app + endpoint),
    save.click(),
  ]);
  const payload = request.postDataJSON();
  expect(payload).not.toHaveProperty("name");
  await expect(save).toHaveCount(0, { timeout: 25_000 });
  return payload;
}

export async function preview(page: Page, name: string) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("team-name")).toHaveCount(0);
  await expect(dialog.locator('input[type="text"], input:not([type]), [contenteditable="true"]')).toHaveCount(0);
  await expect(dialog.getByTestId("team-name-preview")).toHaveText(name);
}

export async function create(page: Page, name: string, leader: Person, seller: Person) {
  await page.goto(adminPage);
  await page.getByTestId("team-create").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(seller.runId);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId("team-submit")).toBeDisabled();
  await choose(page, leader.runId);
  await preview(page, name);
  await expect(dialog.getByRole("textbox")).toHaveCount(1);
  await expect(dialog.getByTestId("team-description")).toHaveValue("");
  expect(await submit(page)).toMatchObject({ action: "create", leader_id: leader.id, description: "" });
  await expect(page.getByTestId("team-detail-" + leader.id)).toBeVisible();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

// 其他字段均有效，包括真实编辑版本。拒绝原因必须是伪造名称，不能靠过期版本拦下。
export async function rejectName(page: Page, action: TeamAction, name: string) {
  const response = await page.request.post(endpoint, { data: { ...action, name } });
  expect(response.status()).toBe(400);
  expect(await response.json()).toMatchObject({ error: "team_name_fixed" });
}

export async function verifyDescription(admin: Page, manager: Page, team: TeamCase) {
  const before = team.read().teams;
  const [a, b] = before;
  const board: TeamBoard = await (await manager.request.get(endpoint)).json();
  const [current] = board.teams;
  expect(current.id).toBe(a.id);
  const edit = { action: "edit" as const, team_id: a.id, version: current.updated_at, description: team.description };
  await rejectName(manager, { ...edit, request_id: randomUUID() }, b.name);
  await rejectName(admin, { ...edit, request_id: randomUUID() }, "Manual " + team.admin.runId);
  expect(team.read().teams).toEqual(before);
  await admin.getByTestId("team-open-" + a.id).click();
  for (const view of [admin, manager]) {
    await view.getByTestId("team-edit").click();
    await preview(view, a.name);
    await expect(view.getByRole("dialog").getByRole("textbox")).toHaveCount(1);
    await expect(view.getByTestId("team-description")).toHaveValue("");
    if (view === admin) await view.keyboard.press("Escape");
  }
  await manager.getByTestId("team-description").fill(team.description);
  expect(await submit(manager)).toMatchObject(edit);
  expect(team.read().teams).toEqual([{ ...a, description: team.description }, b]);
  for (const view of [manager, admin]) {
    await view.reload();
    if (view === admin) await view.getByTestId("team-open-" + a.id).click();
    await expect(view.getByText(a.name, { exact: true }).first()).toBeVisible();
    await expect(view.getByText(team.description, { exact: true }).first()).toBeVisible();
  }
}
