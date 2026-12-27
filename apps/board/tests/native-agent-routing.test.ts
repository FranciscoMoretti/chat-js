import { expect, test } from "bun:test";
import { nativeApprovalProfile } from "../agent/lib/native-profile";
import { nativeTargets } from "../lib/workspace/native-agent-routing";
import { agentProfileHandle } from "../lib/workspace/agent-profile";
import type { SavedAgent } from "../lib/workspace/agent-profile";
import {
  directAgentProfile,
  directChannel,
  parseDirectAgentProfile,
} from "../lib/workspace/direct";

const principal = "board";
const agent = (id: string): SavedAgent => ({
  id,
  name: id,
  handle: id,
  model: null,
  instructions: "",
  paused: false,
  revision: 1,
});
const developer = agent("00000000-0000-4000-8000-000000000001");
const accountant = agent("00000000-0000-4000-8000-000000000002");
const members = [developer, accountant];
const actor = (item: SavedAgent) =>
  `${principal}+${agentProfileHandle(item.id)}`;
const base = {
  id: "42",
  text: "",
  re: null,
  channel: "workspace/docs",
  by: { actor: "board+m-human", principal, profile: "m-human" },
};
const self = { actor: principal };

test("one task selects its assignee and its initial post cannot also wake the same agent", async () => {
  const task = { ...base, task: { for: actor(developer), state: "ready" } };
  const match = { kind: "task" as const, task, self };
  const targets = await nativeTargets(match, members, principal, "workspace/");
  expect(targets.map((target) => target.profile)).toEqual([
    agentProfileHandle(developer.id),
  ]);
  expect(
    await nativeTargets(
      {
        kind: "message",
        message: task,
        self,
        mentions: [actor(developer)],
        thread: async () => await Promise.resolve(task),
      },
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
});

test("task opening mentions exclude only the assigned agent", async () => {
  const task = { ...base, task: { for: actor(developer), state: "ready" } };
  const targets = await nativeTargets(
    {
      kind: "message",
      message: task,
      self,
      mentions: [actor(developer), actor(accountant)],
      thread: async () => await Promise.resolve(task),
    },
    members,
    principal,
    "workspace/"
  );
  expect(targets.map(({ profile }) => profile)).toEqual([
    agentProfileHandle(accountant.id),
  ]);
});

test("human followups continue the current assignee unless explicitly addressed elsewhere", async () => {
  const task = { ...base, task: { for: actor(developer), state: "completed" } };
  const reply = {
    kind: "message" as const,
    message: { ...base, id: "43", re: task.id },
    self,
    mentions: [],
    thread: async () => await Promise.resolve(task),
  };
  const targets = await nativeTargets(reply, members, principal, "workspace/");
  expect(targets.map(({ profile }) => profile)).toEqual([
    agentProfileHandle(developer.id),
  ]);
  expect(targets[0]?.sessionAddress).toBe(`${developer.id}:${task.id}`);
  const explicit = await nativeTargets(
    { ...reply, mentions: [actor(accountant)] },
    members,
    principal,
    "workspace/"
  );
  expect(explicit.map(({ profile }) => profile)).toEqual([
    agentProfileHandle(accountant.id),
  ]);
  expect(
    await nativeTargets(
      { ...reply, mentions: [`${principal}+agent`] },
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
  expect(
    await nativeTargets(
      {
        ...reply,
        message: { ...reply.message, text: "@agent please take over" },
      },
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
  expect(
    await nativeTargets(
      reply,
      [{ ...developer, paused: true }, accountant],
      principal,
      "workspace/"
    )
  ).toEqual([]);
});

test("an unaddressed reply cannot start work before a task is held", async () => {
  const reply = { ...base, id: "43", re: base.id };
  const match = (state: string, claim?: { actor: string; until: string }) => ({
    kind: "message" as const,
    message: reply,
    self,
    mentions: [],
    thread: async () =>
      await Promise.resolve({
        ...base,
        task: { for: actor(developer), state, claim },
      }),
  });
  const pending = await Promise.all(
    ["waiting", "ready", "blocked"].map(
      async (state) =>
        await nativeTargets(match(state), members, principal, "workspace/")
    )
  );
  expect(pending).toEqual([[], [], []]);
  expect(
    await nativeTargets(
      match("claimed", {
        actor: actor(developer),
        until: new Date(0).toISOString(),
      }),
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
  const held = await nativeTargets(
    match("claimed", {
      actor: actor(developer),
      until: new Date(Date.now() + 60_000).toISOString(),
    }),
    members,
    principal,
    "workspace/"
  );
  expect(held.map(({ profile }) => profile)).toEqual([
    agentProfileHandle(developer.id),
  ]);
});

test("a mention separates sessions by agent and rejects another workspace or agent-generated messages", async () => {
  const match = {
    kind: "message" as const,
    message: base,
    self,
    mentions: [actor(developer), actor(accountant)],
    thread: async () => await Promise.resolve(base),
  };
  const targets = await nativeTargets(match, members, principal, "workspace/");
  const addresses = targets.map((target) => target.sessionAddress);
  expect(new Set(addresses).size).toBe(2);
  expect(await nativeTargets(match, members, principal, "private/")).toEqual(
    []
  );
  expect(
    await nativeTargets(
      {
        ...match,
        message: {
          ...base,
          by: {
            ...base.by,
            actor: actor(developer),
            profile: agentProfileHandle(developer.id),
          },
        },
      },
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
  expect(
    await nativeTargets(
      match,
      members.map((item) => ({ ...item, paused: true })),
      principal,
      "workspace/"
    )
  ).toEqual([]);
});

test("private direct messages route only their member to the selected agent's scoped profile", async () => {
  const human = "m-owner-0123456789abcdef";
  const target = agentProfileHandle(developer.id);
  const channel = directChannel(human, target);
  const message = {
    ...base,
    channel,
    by: { actor: `${principal}+${human}`, principal, profile: human },
  };
  const match = {
    kind: "message" as const,
    message,
    self,
    mentions: [],
    thread: async () => await Promise.resolve(message),
  };
  const [delivery] = await nativeTargets(
    match,
    members,
    principal,
    "workspace/"
  );
  expect(delivery?.profile).toBe(directAgentProfile(human, target));
  expect(parseDirectAgentProfile(delivery?.profile ?? "")).toEqual({
    humanKey: human.slice(-14),
    agentKey: target.slice(-14),
  });
  expect(delivery?.can).toEqual({ [channel]: ["read", "post", "react"] });
  expect(
    nativeApprovalProfile({
      authenticator: "board-watcher",
      attributes: delivery?.authAttributes ?? {},
    })
  ).toBe(delivery?.profile);
  expect(
    nativeApprovalProfile({
      authenticator: "board-watcher",
      attributes: { chatjsAgentId: developer.id },
    })
  ).toBeNull();
  expect(
    nativeApprovalProfile({
      authenticator: "other-channel",
      attributes: delivery?.authAttributes ?? {},
    })
  ).toBeNull();
  expect(
    await nativeTargets(
      {
        ...match,
        message: {
          ...message,
          by: { ...message.by, profile: "m-other-fedcba9876543210" },
        },
      },
      members,
      principal,
      "workspace/"
    )
  ).toEqual([]);
});
