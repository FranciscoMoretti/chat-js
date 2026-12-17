import { expect } from "playwright/test";
import type { APIRequestContext, Page } from "playwright/test";
import { z } from "zod";
import type { InstalledBoard } from "./runtime";
import { run } from "../run-command";

export const seed = async (
  request: APIRequestContext,
  { env, cwd, url: appUrl }: InstalledBoard
) => {
  const secret = env.FACTORY_BOARD_SECRET;
  if (env.FACTORY_LOCAL_BOARD !== "1") {
    const result = await request.post(`${appUrl}/api/board/messages`, {
      headers: { authorization: `Bearer ${secret}` },
      data: { channel: "project-factory/docs", text: "Publishing guide" },
    });
    expect(result.status(), await result.text()).toBe(201);
    return;
  }
  const headers = { authorization: `Bearer ${secret}` };
  const get = async (route: string) => {
    const response = await request.get(
      new URL(`/api/board/${route}`, appUrl).href,
      {
        headers,
      }
    );
    expect(response.ok()).toBe(true);
    const body: unknown = await response.json();
    return body;
  };

  const empty = z
    .object({ channels: z.array(z.unknown()) })
    .parse(await get("channels"));
  expect(empty.channels, "Use a fresh local Board for the seed test.").toEqual(
    []
  );
  await run(cwd, ["bun", "run", "factory:seed"], 30_000, env);

  const worker = z
    .object({ actor: z.string(), principal: z.string() })
    .parse(await get("me"));
  const { tasks } = z
    .object({
      tasks: z.array(
        z.object({
          message: z.object({
            text: z.string(),
            task: z.object({
              by: z.string(),
              owner: z.string(),
              state: z.string(),
            }),
          }),
        })
      ),
    })
    .parse(await get("tasks?state=blocked"));
  const decision = tasks.find(({ message }) =>
    message.text.startsWith("**Choose how long titles wrap**")
  );
  expect(decision?.message.task).toMatchObject({
    by: `${worker.principal}+agent`,
    owner: worker.principal,
    state: "blocked",
  });
};

export const signIn = async (page: Page, installedUrl: string) => {
  const deepLink = "/board/c/project-factory/docs";
  await page.goto(new URL(deepLink, installedUrl).href);
  await expect(page).toHaveURL(/\/login\?/u);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(deepLink);
  const proxy = new URL("/api/factory-board/", installedUrl);
  const headers = { "x-factory-board": "1" };
  const blocked = await page.request.get(new URL("me", proxy).href, {
    headers,
  });
  expect(blocked.status()).toBe(401);

  await page.goto(new URL("/api/dev-login", installedUrl).href);
  const eventStream = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/factory-board/events"
  );
  await page.goto(new URL(deepLink, installedUrl).href);
  const live = await eventStream;
  expect(live.headers()["content-type"]).toContain("text/event-stream");
  const verified = await page.request.get(new URL("me", proxy).href, {
    headers,
  });
  expect(verified.ok()).toBe(true);
  const identity = z
    .object({ actor: z.string(), handle: z.string() })
    .parse(await verified.json());
  expect(identity.handle).toMatch(/\/m-dev-user-/u);
  await expect(
    page.getByRole("textbox", { name: "Who's posting?" })
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Search Board" })
  ).toBeVisible();

  const forged = {
    ...headers,
    origin: proxy.origin,
    "x-board-profile": "factory",
    "x-board-can": "project-factory/=read,post,react,label",
  };
  const posted = await page.request.post(new URL("messages", proxy).href, {
    headers: forged,
    data: {
      channel: "project-factory/docs",
      id: "board-ownership",
      text: "Attributed by the server",
    },
  });
  expect(posted.status(), await posted.text()).toBe(201);
  await expect(
    page.getByText("Attributed by the server", { exact: true })
  ).toBeVisible();
  const created = z
    .object({
      message: z.object({
        id: z.string(),
        by: z.object({ actor: z.string() }),
      }),
    })
    .parse(await posted.json());
  expect(created.message.by.actor).toBe(identity.actor);
  const retry = await page.request.post(new URL("messages", proxy).href, {
    headers: forged,
    data: {
      channel: "project-factory/docs",
      id: "board-ownership",
      text: "Attributed by the server",
    },
  });
  expect(await retry.json()).toMatchObject({
    message: { id: created.message.id, by: { actor: identity.actor } },
  });
  const worker = await page.request.get(
    new URL("/api/board/me", installedUrl).href,
    { headers: forged }
  );
  expect(worker.status()).toBe(401);
  const outside = await page.request.post(new URL("messages", proxy).href, {
    headers: forged,
    data: { channel: "another-project/private", text: "Out of scope" },
  });
  expect(outside.status()).toBe(403);

  const visible = await page.request.get(new URL("channels", proxy).href, {
    headers,
  });
  expect(await visible.text()).not.toContain("another-project/private");

  return identity;
};
