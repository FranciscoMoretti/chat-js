import { expect as baseExpect } from "playwright/test";
import type { Page, Locator } from "playwright/test";
import { z } from "zod";

const expect = baseExpect.configure({ timeout: 15_000 });
const channel = "workspace/docs";
const button = (location: Page | Locator, name: string) =>
  location.getByRole("button", { name, exact: true });
const thread = (page: Page) =>
  page.getByRole("region", { name: "Thread", exact: true });
const panel = (page: Page) =>
  thread(page).getByRole("group", { name: "Task", exact: true });
const open = async (page: Page, id: string) => {
  await page.goto(`/board/c/${channel}?thread=${id}`);
  await expect(panel(page)).toBeVisible();
};

const create = async (page: Page, text: string) => {
  const response = await page.request.post("/api/workspace/board/tasks", {
    headers: { origin: new URL(page.url()).origin, "x-chatjs-board": "1" },
    data: { text, channel },
  });
  expect(response.status(), await response.text()).toBe(201);
  return z
    .object({ task: z.object({ id: z.string() }) })
    .parse(await response.json()).task.id;
};

const explain = async (page: Page, action: string, reason: string) => {
  const task = panel(page);
  await button(task, action).click();
  await task.getByRole("textbox", { name: "Reason" }).fill(reason);
  await button(task, `Confirm ${action.toLowerCase().split(" ")[0]}`).click();
  await expect(task.getByText(reason, { exact: true })).toBeVisible();
};

const schedules = async (page: Page, other: Page, id: string) => {
  const view = thread(page);
  await button(view, "Schedule message").click();
  await button(view, "Remind thread in 1 hour").click();
  const sent = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/schedules")
  );
  await button(view, "Send").click();
  const response = await sent;
  const { schedule } = z
    .object({ schedule: z.object({ id: z.string() }) })
    .parse(await response.json());
  const forbidden = await other.request.post(
    `/api/workspace/board/schedules/${schedule.id}/cancel`,
    {
      headers: { origin: new URL(other.url()).origin, "x-chatjs-board": "1" },
      data: {},
    }
  );
  expect(forbidden.status()).toBe(403);
  const scheduled = view.getByText("Scheduled messages (1)");
  await scheduled.click();
  const reminder = "Reminder to follow up on this thread.";
  await expect(view.getByText(reminder, { exact: true })).toBeVisible();
  await button(view, `Cancel scheduled message ${reminder}`).click();
  await expect(scheduled).toHaveCount(0);
  const delivery = await page.request.post("/api/workspace/board/schedules", {
    headers: { origin: new URL(page.url()).origin, "x-chatjs-board": "1" },
    data: { text: "Time to check in", in: "3s", re: id },
  });
  expect(delivery.status(), await delivery.text()).toBe(201);
  await expect(
    thread(other).getByText("Time to check in", { exact: true })
  ).toHaveCount(1, { timeout: 30_000 });
};

export const verifyTasks = async (owner: Page, member: Page) => {
  const prerequisite = await create(owner, "Review a change");
  const id = await create(owner, "Publish after review");
  await open(owner, id);
  const task = panel(owner);
  await button(task, "Task details").click();
  const assignee = task.getByLabel("Assigned to");
  await assignee.selectOption({ label: "Agent" });
  await expect(task.getByText("Agent", { exact: true }).first()).toBeVisible();
  await assignee.selectOption({ label: "Team Member" });
  await expect(
    task.getByText("Team Member", { exact: true }).first()
  ).toBeVisible();
  const outsider = await owner.request.post(
    `/api/workspace/board/tasks/${id}/assign`,
    {
      headers: { origin: new URL(owner.url()).origin, "x-chatjs-board": "1" },
      data: { for: "vercel:user:local-board-worker+unknown" },
    }
  );
  expect(outsider.status()).toBe(400);
  const needs = task.getByLabel("Depends on");
  await needs.selectOption(prerequisite);
  await expect(task.getByText("waiting", { exact: true })).toBeVisible();
  await owner.goto("/board/tasks?state=waiting&channel=workspace%2Fdocs");
  const queue = owner.getByRole("region", { name: "Tasks", exact: true });
  await queue.getByRole("button", { name: /Publish after review/u }).click();
  await owner.reload();
  await panel(owner)
    .getByRole("button", { name: /Review a change/u })
    .click();
  await expect(
    thread(owner).getByRole("article").getByText("Review a change")
  ).toBeVisible();
  await owner.goBack();
  await expect(
    panel(owner).getByText("waiting", { exact: true })
  ).toBeVisible();
  await button(thread(owner), "Close thread").click();
  await expect(owner).toHaveURL(
    /board\/tasks\?state=waiting&channel=workspace%2Fdocs$/u
  );
  await open(member, id);
  await expect(button(panel(member), "Claim")).toHaveCount(0);
  const forbidden = await member.request.post(
    `/api/workspace/board/tasks/${id}/assign`,
    {
      headers: { origin: new URL(member.url()).origin, "x-chatjs-board": "1" },
      data: { for: null },
    }
  );
  expect(forbidden.status()).toBe(403);
  await open(owner, prerequisite);
  await button(panel(owner), "Claim").click();
  await expect(button(panel(owner), "Complete")).toBeEnabled();
  await owner
    .locator('[data-slot="sidebar-footer"]')
    .getByRole("button")
    .first()
    .click();
  const warning = owner
    .waitForEvent("dialog", { timeout: 5000 })
    .then(async (dialog) => {
      await dialog.dismiss();
      return dialog.type();
    });
  await owner.getByRole("menuitem", { name: "Settings", exact: true }).click();
  expect(await warning).toBe("beforeunload");
  await button(panel(owner), "Complete").click();
  await expect(button(panel(member), "Claim")).toBeVisible();
  await open(owner, id);
  await expect(button(panel(owner), "Claim")).toHaveCount(0);
  await button(panel(member), "Claim").click();
  await expect(button(panel(member), "Release")).toBeEnabled();
  const invalidClaim = await owner.request.post(
    `/api/workspace/board/tasks/${id}/complete`,
    {
      headers: { origin: new URL(owner.url()).origin, "x-chatjs-board": "1" },
      data: { epoch: 1, token: "not-a-claim" },
    }
  );
  expect(invalidClaim.status()).toBe(403);
  await button(panel(member), "Release").click();
  // A click in one tab does not wait for the mutation in the other.
  // An owner's block must follow the member's confirmed release.
  await expect(button(panel(member), "Claim")).toBeEnabled();
  await explain(owner, "Block", "Waiting for approval");
  await expect(
    panel(member).getByText("Waiting for approval", { exact: true })
  ).toBeVisible();
  await expect(button(panel(member), "Claim")).toHaveCount(0);
  await button(panel(owner), "Unblock").click();
  await button(panel(member), "Claim").click();
  await explain(member, "Fail", "Needs another pass");
  await button(panel(owner), "Reopen").click();
  await button(panel(member), "Claim").click();
  // Renewal disables the fieldset and can blur the result input mid-fill.
  const [renewed] = await Promise.all([
    member.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith(`/tasks/${id}/renew`)
    ),
    button(panel(member), "Renew").click(),
  ]);
  expect(renewed.status()).toBe(200);
  const result = panel(member).getByLabel("Task result");
  const approval = "Approved by reviewer";
  await result.fill(approval);
  await expect(result).toHaveValue(approval);
  await button(panel(member), "Complete").click();
  await expect(task.getByText(approval)).toBeVisible();
  await expect(task.getByText("completed", { exact: true })).toBeVisible();
  await button(task, "Task details").click();
  await expect(
    task.getByRole("listitem").filter({ hasText: "reopened" })
  ).toHaveCount(1);
  await schedules(owner, member, id);
  const canceled = await create(owner, "Cancel this duplicate");
  await open(owner, canceled);
  await explain(owner, "Cancel task", "Duplicate work");
  await expect(
    panel(owner).getByText("canceled", { exact: true })
  ).toBeVisible();
};
