import { expect, test } from "bun:test";
import { makeBoardClient } from "./transport";

test("only Board stores with signed upload tickets can exceed the inline limit", async () => {
  const inline = makeBoardClient({ directUploads: false });
  const signed = makeBoardClient({ directUploads: true });
  expect(inline.fileLimit).toBe(4 * 1024 * 1024);
  expect(signed.fileLimit).toBe(100 * 1024 * 1024);
  const file = new File([new Uint8Array(inline.fileLimit + 1)], "large.txt");
  await expect(inline.upload(file)).rejects.toThrow("up to 4 MB");
});

test("member inbox filters and task filters apply on every server page", async () => {
  const reads: URLSearchParams[] = [];
  const client = makeBoardClient({
    request: async (request) => {
      reads.push(new URL(request.url).searchParams);
      return await Promise.resolve(Response.json({ tasks: [], cursor: "" }));
    },
  });
  const { signal } = new AbortController();
  await client.inbox("cursor", signal, "snoozed");
  await client.tasks("blocked", "next", signal, {
    channel: "workspace/docs",
    for: "member+agent",
  });
  expect(Object.fromEntries(reads[0])).toEqual({
    before: "cursor",
    snoozed: "true",
  });
  expect(Object.fromEntries(reads[1])).toMatchObject({
    after: "next",
    for: "member+agent",
    state: "blocked",
    channel: "workspace/docs",
  });
});
