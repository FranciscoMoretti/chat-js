import { expect } from "playwright/test";
import type { Sql } from "postgres";
import type { Page, Response } from "playwright/test";
import { z } from "zod";

const subscribe = async (member: Page) => {
  const cookies = await member.context().cookies();
  const events = await fetch(
    new URL("/api/workspace/board/events", member.url()),
    {
      headers: {
        accept: "text/event-stream",
        cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
      },
      signal: AbortSignal.timeout(25_000),
    }
  );
  expect(events.status).toBe(200);
  expect(events.headers.get("content-type")).toContain("text/event-stream");
  return events;
};

export const verifyWorkspace = async (owner: Page, member: Page, db: Sql) => {
  const settings = "/api/workspace";
  const { origin } = new URL(owner.url());
  const headers = { origin };
  const invite = { action: "invite", email: "outsider@example.com" };
  const forbidden = await member.request.post(settings, {
    headers,
    data: invite,
  });
  expect(forbidden.status()).toBe(403);
  const crossOrigin = await owner.request.post(settings, {
    headers: { origin: "https://other.example.com" },
    data: invite,
  });
  expect(crossOrigin.status()).toBe(403);
  const invalid = await owner.request.post(settings, {
    headers,
    data: { action: "invite", email: "invalid" },
  });
  expect(invalid.status()).toBe(400);
  await owner.goto("/settings");
  await expect(
    owner.getByRole("heading", { name: "Workspace health" })
  ).toBeVisible();
  await expect(
    owner.getByRole("heading", { name: "Workspace settings" })
  ).toBeVisible();
  await owner.getByLabel("Display name").fill("Team Owner");
  await owner.getByLabel("Task assignments").uncheck();
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(owner.getByText("Settings saved")).toBeVisible();
  // A profile save after removing notification controls must preserve the opt-out.
  const profileOnly = await owner.request.post(settings, {
    headers,
    data: { action: "profile", name: "Team Owner" },
  });
  expect(profileOnly.status()).toBe(200);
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
  await expect(
    member.getByRole("heading", { name: "Workspace health" })
  ).toHaveCount(0);
  const personal = await member.request.get(settings);
  expect(await personal.json()).toMatchObject({
    role: "member",
    invitations: [],
  });
  const capture = process.env.BOARD_CAPTURE_DIR;
  if (capture !== undefined && capture !== "") {
    await owner.screenshot({
      path: `${capture}/workspace.png`,
      fullPage: true,
    });
    const viewport = member.viewportSize();
    await member.setViewportSize({ width: 390, height: 844 });
    await member.screenshot({ path: `${capture}/member.png`, fullPage: true });
    if (viewport) {
      await member.setViewportSize(viewport);
    }
  }
  const scheduleHeaders = { origin, "x-chatjs-board": "1" };
  const future = await member.request.post("/api/workspace/board/schedules", {
    headers: scheduleHeaders,
    data: {
      channel: "workspace/docs",
      text: "Must not survive revocation",
      in: "1h",
    },
  });
  expect(future.status(), await future.text()).toBe(201);
  const live = await subscribe(member);
  await owner
    .getByRole("listitem")
    .filter({ hasText: "member@example.com" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await owner.getByRole("button", { name: "Confirm removal" }).click();
  await expect(
    owner.getByText("member@example.com", { exact: true })
  ).toHaveCount(0);
  const post = await owner.request.post("/api/workspace/board/messages", {
    headers: { origin, "x-chatjs-board": "1" },
    data: {
      channel: "workspace/docs",
      text: "Private after revocation",
      id: "after-removal",
    },
  });
  expect(post.ok()).toBe(true);
  const received = await live.text();
  expect(received).not.toContain("Private after revocation");
  for (const path of [settings, "/api/workspace/board/me"]) {
    // Each request reuses the same previously authorized session.
    // oxlint-disable-next-line no-await-in-loop
    const access = await member.request.get(path, {
      headers: { "x-chatjs-board": "1" },
    });
    expect(access.status(), path).toBe(403);
  }
  await member.goto("/board?workspace=legacy");
  await expect(member.getByText("This workspace is private")).toBeVisible();
  // Observe hydration without adding another wait or changing the UI deadline.
  const channels: Response[] = [];
  const recordChannels = (response: Response) => {
    if (
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === "/api/workspace/board/channels"
    ) {
      channels.push(response);
    }
  };
  member.on("response", recordChannels);
  try {
    await member.getByRole("link", { name: "My workspace" }).click();
    await member.waitForURL((url) => {
      const workspace = url.searchParams.get("workspace");
      return url.pathname === "/board" && z.uuid().safeParse(workspace).success;
    });
    // The first visit provisions the private backend and hydrates the sidebar.
    await expect(
      member.getByRole("button", { name: "general", exact: true })
    ).toBeVisible({ timeout: 15_000 });
  } finally {
    member.off("response", recordChannels);
  }
  const workspace = new URL(member.url()).searchParams.get("workspace");
  const first = channels.find(
    (response) =>
      new URL(response.url()).searchParams.get("workspace") === workspace
  );
  expect(first?.status(), "personal workspace channel list").toBe(200);
  // Restore the durable state left by an interrupted scheduler cancellation.
  await db`UPDATE "BoardInvitation" SET "cleanupPending"=true WHERE email='member@example.com' AND NOT granted`;
  await owner.reload();
  const retry = owner.getByRole("button", { name: "Retry removal" });
  await expect(retry).toBeVisible();
  const early = await owner.request.post(settings, {
    headers,
    data: { action: "invite", email: "member@example.com" },
  });
  expect(early.status()).toBe(409);
  if (capture !== undefined && capture !== "") {
    await owner.screenshot({
      path: `${capture}/retry-removal.png`,
      fullPage: true,
    });
  }
  await retry.click();
  await owner.getByRole("button", { name: "Confirm removal" }).click();
  await expect(retry).toHaveCount(0);
  await owner.getByLabel("Member email").fill("member@example.com");
  await owner.getByRole("button", { name: "Grant access" }).click();
  await expect(
    owner.getByText("member@example.com", { exact: true })
  ).toBeVisible();
  const restored = await member.request.get(settings);
  expect(restored.status()).toBe(200);
  const remaining = await member.request.get("/api/workspace/board/schedules", {
    headers: scheduleHeaders,
  });
  expect(remaining.status()).toBe(200);
  expect(await remaining.text()).not.toContain("Must not survive revocation");
};
