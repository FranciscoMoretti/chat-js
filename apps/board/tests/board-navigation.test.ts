import { test, expect } from "bun:test";
import { boardLocation, boardHref } from "../components/board/location";
import { matchesLabel, parseLabels } from "../components/board/labels";
import { makeBoardClient } from "../components/board/client";

test("task and inbox links preserve filters and selection independently", () => {
  for (const href of [
    "/board/tasks?state=blocked&owner=workspace%2Bowner&for=workspace%2Bagent&channel=workspace%2Fdocs&label=team%3Ddesign&thread=33",
    "/board/inbox?show=snoozed&thread=14&message=19&item=19",
    "/board/c/workspace/design/docs?from=workspace%2Bowner&text=follow+up&thread=msg_ab&message=msg_bc",
    "/board/schedules?show=all",
    "/board?channel=workspace%2Fdocs&thread=1&message=2",
  ]) {
    const url = new URL(href, "https://example.test");
    const current = boardLocation(
      url.pathname.split("/").slice(2),
      url.searchParams
    );
    expect(boardHref(current)).toBe(href);
    expect(boardHref({ ...current, thread: undefined })).toBe(
      href.split("&thread=")[0]
    );
  }
  expect(boardLocation(["tasks", "extra"]).view).toBe("missing");
  expect(boardLocation(["unknown"]).view).toBe("missing");
  expect(
    boardLocation(["inbox"], new URLSearchParams("show=untrusted&item=1")).item
  ).toBeUndefined();
});
test("channel links round-trip Unicode names without accepting path separators", () => {
  const channel = "workspace/café";
  const href = boardHref({ view: "channel", channel });
  expect(href).toBe("/board/c/workspace/caf%C3%A9");
  expect(
    boardLocation(href.split("/").slice(2).map(decodeURIComponent))
  ).toMatchObject({ view: "channel", channel });
  for (const part of ["..", "docs/web", ""]) {
    expect(boardLocation(["c", "workspace", part]).view).toBe("missing");
  }
});

test("label values can include equals and reserved keys cannot be submitted", () => {
  expect(parseLabels("priority=high, value=a=b")).toEqual({
    priority: "high",
    value: "a=b",
  });
  expect(matchesLabel("type=a=b|c", { type: "a=b" })).toBe(true);
  expect(matchesLabel("type=c", { type: "a=b" }, { type: "c" })).toBe(true);
  expect(matchesLabel("type=a", { type: "a=b" })).toBe(false);
  expect(() => parseLabels("board.task=completed")).toThrow();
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
