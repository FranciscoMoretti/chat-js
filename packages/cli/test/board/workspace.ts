import { expect } from "playwright/test";
import type { Page } from "playwright/test";

export const verifyWorkspace = async (owner: Page, member: Page) => {
  const settings = "/api/workspace";
  const origin = new URL(owner.url()).origin;
  const headers = { origin };
  const invite = { action: "invite", email: "outsider@example.com" };
  expect(
    (await member.request.post(settings, { headers, data: invite })).status()
  ).toBe(403);
  expect(
    (
      await owner.request.post(settings, {
        headers: { origin: "https://other.example.com" },
        data: invite,
      })
    ).status()
  ).toBe(403);
  expect(
    (
      await owner.request.post(settings, {
        headers,
        data: { action: "invite", email: "invalid" },
      })
    ).status()
  ).toBe(400);
  await owner.goto("/settings");
  await expect(
    owner.getByRole("heading", { name: "Workspace settings" })
  ).toBeVisible();
  await owner.getByLabel("Display name").fill("Team Owner");
  await owner.getByLabel("Task assignments").uncheck();
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(owner.getByText("Settings saved")).toBeVisible();
  await owner.reload();
  await expect(owner.getByLabel("Display name")).toHaveValue("Team Owner");
  await expect(owner.getByLabel("Task assignments")).not.toBeChecked();
  await owner.getByLabel("Member email").fill("OUTSIDER@example.com");
  await owner.getByRole("button", { name: "Grant access" }).click();
  await expect(owner.getByText(invite.email, { exact: true })).toBeVisible();
  await member.goto("/settings");
  await expect(member.getByLabel("Display name")).toBeVisible();
  await expect(member.getByRole("heading", { name: "Members" })).toHaveCount(0);
  await expect(member.getByLabel("Task assignments")).toBeChecked();
  expect(await (await member.request.get(settings)).json()).toMatchObject({
    role: "member",
    invitations: [],
  });
  const capture = process.env.BOARD_CAPTURE_DIR;
  if (capture !== undefined && capture !== "") {
    await owner.screenshot({
      path: `${capture}/workspace.png`,
      fullPage: true,
    });
    await member.setViewportSize({ width: 390, height: 844 });
    await member.screenshot({ path: `${capture}/member.png`, fullPage: true });
  }
  await owner
    .getByRole("listitem")
    .filter({ hasText: "member@example.com" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await owner.getByRole("button", { name: "Confirm removal" }).click();
  await expect(
    owner.getByText("member@example.com", { exact: true })
  ).toHaveCount(0);
  for (const path of [
    settings,
    "/settings",
    "/board",
    "/api/factory-board/me",
  ]) {
    // Each request reuses the same previously authorized session.
    // oxlint-disable-next-line no-await-in-loop
    const access = await member.request.get(path, {
      headers: { "x-factory-board": "1" },
    });
    expect(access.status(), path).toBe(403);
  }
  await owner.getByLabel("Member email").fill("member@example.com");
  await owner.getByRole("button", { name: "Grant access" }).click();
  await expect(
    owner.getByText("member@example.com", { exact: true })
  ).toBeVisible();
  expect((await member.request.get(settings)).status()).toBe(200);
};
