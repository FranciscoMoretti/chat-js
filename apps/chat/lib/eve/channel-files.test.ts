import { beforeEach, expect, it, vi } from "vitest";
import type { callChatApp } from "./call-chat-app";
import { fetchEveChannelFile } from "./channel-files";

const request = vi.hoisted(() => vi.fn<typeof callChatApp>());
vi.mock("./call-chat-app", () => ({ callChatApp: request }));

const key = "abcdefghijklmnopqrstuvwx.png";
const owner = {
  attributes: {},
  authenticator: "chatjs-gateway",
  principalId: "destination-owner",
  principalType: "user",
} satisfies NonNullable<
  NonNullable<Parameters<typeof fetchEveChannelFile>[1]>["session"]
>["auth"]["current"];
const context = {
  session: { id: "native-session", auth: { current: owner, initiator: owner } },
  state: {},
};
const response = {
  sessionId: context.session.id,
  ownerId: owner.principalId,
  key,
  mediaType: "image/png",
  content: Buffer.from("image bytes").toString("base64"),
};
beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue(response);
});

it("requests scoped bytes without forwarding the supplied host", async () => {
  const result = await fetchEveChannelFile(
    `https://untrusted.example/api/files/${key}`,
    context
  );
  expect(request).toHaveBeenCalledExactlyOnceWith("files", {
    kind: "attachment",
    ownerId: owner.principalId,
    sessionId: context.session.id,
    key,
    reservationId: undefined,
  });
  if (!result) {
    throw new Error("Expected channel file");
  }
  expect(result.bytes.toString()).toBe("image bytes");
  expect(result.mediaType).toBe("image/png");
});

it("never reads a foreign or deleted file after an ownership rejection", async () => {
  request.mockRejectedValue(new Error("Not owned"));
  await expect(
    fetchEveChannelFile(`/api/files/${key}`, context)
  ).rejects.toThrow("Not owned");
});
it("does not resolve files without authenticated session context", async () => {
  await expect(fetchEveChannelFile(`/api/files/${key}`)).rejects.toThrow(
    "authenticated owner"
  );
  expect(request).not.toHaveBeenCalled();
});
it.each([
  "https://foreign.example/private",
  "/api/files/../../private",
  "https://foreign.example/?next=/api/files/abcdefghijklmnopqrstuvwx.png",
])(
  "leaves unrelated or malformed URL %s to the channel policy",
  async (url) => {
    expect(await fetchEveChannelFile(url, context)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  }
);

it("does not interpret a native-channel principal as a web account", async () => {
  await expect(
    fetchEveChannelFile(`/api/files/${key}`, {
      session: {
        id: "native",
        auth: {
          current: { ...owner, authenticator: "slack-webhook" },
          initiator: owner,
        },
      },
    })
  ).rejects.toThrow("authenticated owner");
  expect(request).not.toHaveBeenCalled();
});

it.each([
  { ...response, sessionId: "other" },
  { ...response, ownerId: "other" },
  { ...response, key: "abcdefghijklmnopqrstuvwx.txt" },
  { ...response, content: "https://example.com/storage" },
  null,
])(
  "rejects malformed or unrelated file responses without public fallback",
  async (value) => {
    request.mockResolvedValueOnce(value);
    await expect(
      fetchEveChannelFile(`/api/files/${key}`, context)
    ).rejects.toThrow();
  }
);

it("does not let reconnect change the account that owns an attachment", async () => {
  await expect(
    fetchEveChannelFile(`/api/files/${key}`, {
      session: {
        id: context.session.id,
        auth: {
          current: owner,
          initiator: { ...owner, principalId: "another" },
        },
      },
    })
  ).rejects.toThrow("authenticated owner");
  expect(request).not.toHaveBeenCalled();
});
