import { expect as baseExpect } from "playwright/test";
import type { Page } from "playwright/test";
import { z } from "zod";
import { answer, denied, providerError } from "./model";

const expect = baseExpect.configure({ timeout: 60_000 });
const stalled = "Review this slow request";
const ambient = "Discuss the quiet release";
const concurrent = "Review this independent request";

const thread = (page: Page) =>
  page.getByRole("region", { name: "Thread", exact: true });
export const post = async (page: Page, text: string) => {
  const response = await page.request.post("/api/workspace/board/messages", {
    headers: { origin: new URL(page.url()).origin, "x-chatjs-board": "1" },
    data: { channel: "workspace/docs", text },
  });
  expect(response.status(), await response.text()).toBe(201);
  const { message } = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await response.json());
  return message.id;
};
export const open = async (page: Page, id: string) => {
  await page.goto(`/board/c/workspace/docs?thread=${id}`);
  await expect(thread(page)).toBeVisible();
};
export const finished = async (page: Page) => {
  await expect(
    thread(page).getByText("Agent finished", { exact: true })
  ).toBeVisible();
  await expect(thread(page).getByText(answer, { exact: true })).toHaveCount(1);
};
const command = async (
  page: Page,
  id: string,
  sequence: number,
  action: string
) =>
  await page.request.post(`/api/board-runs/${id}`, {
    headers: { origin: new URL(page.url()).origin },
    data: { sequence, action },
  });

export const workerScenario = () => {
  const waiting = Promise.withResolvers<undefined>();
  let ambientSeen = false;
  let slowAttempts = 0;
  let reject = true;
  const intercept = async (body: string) => {
    if (body.includes(ambient)) {
      ambientSeen = true;
    }
    if (body.includes(stalled)) {
      slowAttempts += 1;
      if (slowAttempts === 1) {
        await waiting.promise;
      }
    }
    if (body.includes(denied) && reject) {
      return Response.json(
        {
          error: {
            type: "invalid_request_error",
            message: providerError,
          },
        },
        { status: 400 }
      );
    }
    return null;
  };

  const nativeRequest = "Check the status of the native relay";
  const nativeAnswer = "Confirmed through the native Board tool";
  const seen: string[] = [];
  const script = (body: string, tools: readonly { name: string }[]) => {
    if (!body.includes(nativeRequest) || seen.length >= 2) {
      return answer;
    }
    const operation = seen.length === 0 ? "read" : "reply";
    const tool = tools.find(({ name }) => name.endsWith(`board__${operation}`));
    if (!tool) {
      console.error(
        "Missing Board tool",
        operation,
        tools.map(({ name }) => name)
      );
      return answer;
    }
    seen.push(operation);
    return {
      name: tool.name,
      input: operation === "read" ? {} : { text: nativeAnswer },
    };
  };

  const verify = async (owner: Page, member: Page) => {
    const quiet = await post(member, ambient);
    await expect.poll(() => ambientSeen).toBe(true);
    const id = await post(owner, `@agent ${stalled}`);
    await open(owner, id);
    const view = thread(owner);
    await expect(view.getByText("Agent is working")).toBeVisible();
    await expect.poll(() => slowAttempts).toBe(1);
    const capture = process.env.CHATJS_BOARD_CAPTURE;
    if (capture !== undefined) {
      await owner.screenshot({ path: capture });
    }
    const endpoint = `/api/board-runs/${id}`;
    const anonymous = await fetch(new URL(endpoint, owner.url()));
    expect(anonymous.status).toBe(401);
    const restricted = await member.request.get(endpoint);
    const dto: unknown = await restricted.json();
    const { sequence } = z
      .strictObject({
        sequence: z.number(),
        post: z.literal(id),
        status: z.literal("running"),
        control: z.null(),
      })
      .parse(dto);
    const forged = await owner.request.post(endpoint, {
      headers: { origin: new URL(owner.url()).origin },
      data: { sequence, action: "cancel", sessionId: "untrusted" },
    });
    expect(forged.status()).toBe(400);
    const forbidden = await command(member, id, sequence, "cancel");
    expect(forbidden.status()).toBe(403);
    const activeRetry = await command(owner, id, sequence, "retry");
    expect(activeRetry.status()).toBe(409);
    // A blocked provider in one thread must not stall a second member's thread.
    const second = await post(member, `@agent ${concurrent}`);
    await open(member, second);
    await finished(member);
    await view.getByRole("button", { name: "Stop agent" }).click();
    await expect(view.getByText("Agent stopped")).toBeVisible();
    waiting.resolve();
    await expect(view.getByText(answer, { exact: true })).toHaveCount(0);
    const retries = await Promise.all([
      command(owner, id, sequence, "retry"),
      command(owner, id, sequence, "retry"),
    ]);
    expect(retries.map((response) => response.status())).toContain(202);
    await owner.reload();
    await finished(owner);
    expect(slowAttempts).toBe(2);
    const stale = await command(owner, id, sequence, "cancel");
    expect(stale.status()).toBe(409);
    const failure = await post(member, `@agent ${denied}`);
    await open(member, failure);
    await expect(
      thread(member).getByText("Agent couldn’t finish")
    ).toBeVisible();
    await expect(thread(member)).not.toContainText(providerError);
    reject = false;
    await thread(member).getByRole("button", { name: "Retry agent" }).click();
    await finished(member);
    await open(owner, quiet);
    await expect(
      thread(owner).getByRole("article").getByText(ambient)
    ).toBeVisible();
    await expect(thread(owner).getByRole("article")).toHaveCount(1);
    const ambientStatus = await owner.request.get(`/api/board-runs/${quiet}`);
    expect(await ambientStatus.json()).toBeNull();
    const native = await post(member, nativeRequest);
    await open(owner, native);
    await expect(
      thread(owner).getByText(nativeAnswer, { exact: true })
    ).toHaveCount(1, { timeout: 30_000 });
    expect(seen).toEqual(["read", "reply"]);
  };
  return { intercept, verify, script };
};
