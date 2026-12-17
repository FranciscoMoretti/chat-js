import { expect, test } from "bun:test";
import { channelImages } from "../../../../packages/registry/src/plugins/image-gallery/integrations/board/channel-images";
import fixtures from "./factory-preview-fixtures.mts";

const root = fixtures.messages.find(
  (message) => message.attachments.length > 0
);
if (!root) {
  throw new Error("Expected a Board message with attachments.");
}
const { channel } = root;
const { signal } = new AbortController();
const reply = { ...root, id: "reply", re: root.id };

test("gallery reads only active roots in the requested channel and skips stale or unrelated replies", async () => {
  const message = { ...root, attachments: [] };
  const summary = { message, replies: 4, last: reply };
  const requests: string[] = [];
  const page = await channelImages(
    {
      channel,
      loadThreads: async (options, abort) => {
        expect(abort).toBe(signal);
        expect(options).toEqual({ channel, before: "older", limit: 12 });
        return await Promise.resolve({
          threads: [
            summary,
            { ...summary, message: { ...root, channel: "somewhere-else" } },
            { ...summary, message: { ...root, deleted: true } },
          ],
          cursor: "newest",
          older: "more",
        });
      },
      loadThread: async (id, abort) => {
        expect(abort).toBe(signal);
        requests.push(id);
        return await Promise.resolve({
          message,
          cursor: "newest",
          replies: [
            reply,
            { ...reply, id: "other", channel: "somewhere-else" },
            { ...reply, id: "deleted", deleted: true },
            { ...reply, id: "wrong-root", re: "other-root" },
          ],
        });
      },
    },
    signal,
    "older"
  );
  expect(requests).toEqual([root.id]);
  expect(page.images.map((entry) => [entry.root.id, entry.file.name])).toEqual([
    [root.id, "Social card.jpg"],
  ]);
  expect(page.older).toBe("more");
});

test("a single reply needs no extra fetch, and duplicate cursors cannot loop", async () => {
  const message = { ...root, attachments: [] };
  const load = async (before?: string) =>
    await channelImages(
      {
        channel,
        loadThreads: async () =>
          await Promise.resolve({
            threads: [{ message, replies: 1, last: reply }],
            cursor: "newest",
            older: "older",
          }),
        loadThread: async () =>
          await Promise.reject(new Error("unexpected thread fetch")),
      },
      signal,
      before
    );
  const first = await load();
  expect(first.images).toHaveLength(1);
  expect(load("older")).rejects.toThrow("repeated thread page");
});
