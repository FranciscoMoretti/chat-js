import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { MemoryScopeContext } from "eve/memory";
import { byPrincipal } from "eve/memory/scope";
import { privateMemory } from "../../../agent/bindings/private-memory";
import { bindPrivateMemory, checkChannelMemory } from "./private-memory";

const provider = {
  recall: { "turn.started": async () => await Promise.resolve(null) },
};
const owner = {
  principalType: "user",
  principalId: "owner",
  authenticator: "chatjs-gateway",
  issuer: "chatjs",
  attributes: {},
};
const service = {
  ...owner,
  principalType: "service",
  principalId: "board",
  authenticator: "chatjs-board-threads",
};
const context = (
  auth: MemoryScopeContext["session"]["auth"],
  kind: MemoryScopeContext["channel"]["kind"] = "channel:eve",
  id = "thread"
) => ({
  channel: { kind, metadata: {} },
  session: { id, auth },
  abortSignal: new AbortController().signal,
});

test("only private matching callers resolve provider scopes across turns", async () => {
  const first = context({ current: owner, initiator: owner });
  const next = context(first.session.auth, "channel:eve", "other");
  const profile = privateMemory({ provider, scope: byPrincipal });
  expect(await profile.scope(first)).toBe(byPrincipal(first));
  expect(await profile.scope(next)).toBe(byPrincipal(first));
  const fixed = privateMemory({ provider, scope: "shared" });
  const other = { ...owner, principalId: "other" };
  expect(await fixed.scope(first)).not.toEqual(
    await fixed.scope(context({ current: other, initiator: other }))
  );
  expect(
    await privateMemory({ provider, scope: null }).scope(first)
  ).toBeNull();
});

test("Board, Slack, subagents, mixed and unverified callers disable the entire slot before resolving it", async () => {
  let resolved = false;
  const slot = privateMemory({
    provider,
    scope: () => {
      resolved = true;
      return "private";
    },
  });
  const user = { current: owner, initiator: owner };
  const requests = [
    context(user, "channel:slack"),
    context(user, "channel:board"),
    context(user, "subagent"),
    context({ current: service, initiator: service }),
    context({ ...user, current: null }),
    context({ ...user, initiator: null }),
    context({ ...user, initiator: service }),
    context({ ...user, current: { ...owner, issuer: "other" } }),
    context({ ...user, steeredBy: [service] }),
    ...["one", "two"].map((workspace) => {
      const caller = { ...service, attributes: { workspace } };
      return context(
        { current: caller, initiator: caller },
        "channel:board-threads"
      );
    }),
  ];
  const values = await Promise.all(
    requests.map(async (req) => await slot.scope(req))
  );
  expect(values.every((value) => value === null)).toBe(true);
  expect(resolved).toBe(false);
});

test("staged web and multi-channel memory binds once and leaves tools and independent agents alone", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "eve-memory-"));
  const helper = path.join(root, "agent/lib/private-memory.ts");
  const files = [
    "agent/memory/file.ts",
    "agent/subagents/researcher/memory.ts",
    "agent/tools/memory.ts",
  ];
  const source = "export default defineMemory({scope:byPrincipal,provider});";
  try {
    await bindPrivateMemory(root, true);
    expect(await Bun.file(helper).exists()).toBe(false);
    await Promise.all(
      files.map(async (file) => {
        await mkdir(path.dirname(path.join(root, file)), { recursive: true });
        await writeFile(path.join(root, file), source);
      })
    );
    await bindPrivateMemory(root, false);
    expect(await Bun.file(helper).exists()).toBe(false);
    const channel = [{ files: ["agent/channels/example.ts"] }];
    expect(checkChannelMemory(root, channel)).rejects.toThrow("guard");
    expect(await Bun.file(helper).exists()).toBe(false);
    await mkdir(path.join(root, "agent/channels"));
    await writeFile(path.join(root, "agent/channels/slack.ts"), "");
    await bindPrivateMemory(root, false);
    await bindPrivateMemory(root, true);
    const [profile, child, tool] = await Promise.all(
      files.map(async (file) => await readFile(path.join(root, file), "utf-8"))
    );
    expect(profile).toContain('from "../lib/private-memory"');
    expect(child).toContain('from "../../lib/private-memory"');
    expect(profile.match(/privateMemory\(/gu)).toHaveLength(1);
    expect(tool).toBe(source);
    await checkChannelMemory(root, channel);
    const slot = path.join(root, files[0]);
    await writeFile(slot, source);
    expect(checkChannelMemory(root, channel)).rejects.toThrow("Wrap");
    expect(await readFile(slot, "utf-8")).toBe(source);
    await writeFile(helper, "custom");
    expect(bindPrivateMemory(root, true)).rejects.toThrow("conflicts");
    expect(await readFile(helper, "utf-8")).toBe("custom");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
