import { expect, test } from "bun:test";
import { byPrincipal } from "eve/memory/scope";
import {
  threadAddress,
  threadIdentity,
} from "../chatjs/shared/board/thread-protocol";
import { createHash } from "node:crypto";
import { callerFor, senderFrom } from "../lib/board/trigger";
import { githubWriter } from "../lib/board/github-access";
import { participantFor, participantRequest } from "../lib/board/participants";
import { deploymentPolicy } from "../lib/board/hosted-protocol";
import {
  authenticatedBoardThread,
  deliveryThread,
} from "../agent/lib/board/session";

const sender = { id: 101, login: "octocat" };
test("only a verified importer can attribute a GitHub identity", () => {
  const by = { principal: "board", profile: "github:user:101" };
  const author = {
    kind: "external",
    verified: true,
    name: "octocat",
    platform: "github",
  };
  expect(callerFor({ by, author }, "board")).toEqual(sender);
  expect(
    callerFor(
      { by: { principal: "github:user:101", profile: null }, author },
      "board"
    )
  ).toEqual(sender);
  expect(callerFor({ by, author }, "other")).toBe("participant");
  expect(
    callerFor({ by, author: { ...author, verified: false } }, "board")
  ).toBe("participant");
  expect(callerFor({ by: { ...by, profile: "m-alice" } }, "board")).toBe(
    "team"
  );
  expect(callerFor({ by: { ...by, profile: "m-alice" } }, "another")).toBe(
    "participant"
  );
  expect(senderFrom({ githubSender: JSON.stringify(sender) })).toEqual(sender);
  expect(() => senderFrom({ githubSender: "{}" })).toThrow();
});
test("repository verification binds permission to the original numeric sender and fails closed", async () => {
  const allowed = async (permission: string, id = 101) =>
    await githubWriter("team/repo", sender, "token", (url, init) => {
      expect(url).toBe(
        "https://api.github.com/repos/team/repo/collaborators/octocat/permission"
      );
      expect(init.redirect).toBe("error");
      return Response.json({ permission, user: { id } });
    });
  expect(await allowed("write")).toBe(true);
  expect(await allowed("admin", 102)).toBe(false);
  expect(await allowed("read")).toBe(false);
  expect(
    await githubWriter(
      "team/repo",
      sender,
      "token",
      () => new Response(null, { status: 403 })
    )
  ).toBe(false);
  expect(
    await githubWriter("team/repo", sender, "token", () => {
      throw new Error("unavailable");
    })
  ).toBe(false);
});

test("outside mentions may receive an answer without borrowing privileged tools", () => {
  const identity = {
    principalId: "worker",
    authenticator: "board",
    principalType: "service",
    attributes: { boardParticipant: "outside", boardThread: "42" },
  };
  const auth = { current: identity, initiator: identity };
  expect(deliveryThread({ auth })).toBe("42");
  expect(authenticatedBoardThread({ auth })).toBeUndefined();
  expect(
    deliveryThread({
      auth: {
        ...auth,
        current: { ...identity, attributes: { boardThread: "42" } },
      },
    })
  ).toBeUndefined();
});

test("an independent client cannot widen a channel grant, impersonate a profile or schedule a relay", async () => {
  const token = crypto.randomUUID();
  const entry = {
    name: "ci",
    channel: "rsi",
    sha256: createHash("sha256").update(token).digest("hex"),
  };
  const config = JSON.stringify([entry]);
  const grant = participantFor(token, config);
  if (!grant) {
    throw new Error("no participant grant");
  }
  expect(participantFor(crypto.randomUUID(), config)).toBeNull();
  expect(participantFor(token, JSON.stringify([entry, entry]))).toBeNull();
  expect(participantFor(token, "malformed")).toBeNull();
  const post = async (path: string, target = grant.path) =>
    await participantRequest(
      new Request(`https://example.com/api/board/${path}`, {
        method: "POST",
        headers: { "x-board-can": "*=all", "x-board-profile": "agent" },
        body: JSON.stringify({
          channel: target,
          text: "hello",
          noSync: false,
          task: {},
          as: "agent",
        }),
      }),
      grant
    );
  const scoped = await post("messages");
  expect(scoped.headers.get("x-board-can")).toBe(`${grant.path}=read,post`);
  expect(scoped.headers.get("x-board-profile")).toBe("client");
  expect(await post("tasks/21/claim")).toBeInstanceOf(Response);
  expect(await scoped.json()).toEqual({
    channel: grant.path,
    text: "hello",
    noSync: true,
  });
  expect(await post("messages", "workspace/other")).toBeInstanceOf(Response);
  expect(await post("native/watchers")).toBeInstanceOf(Response);
});

test("opting into tasks allows only lease operations, never a general label grant", async () => {
  const token = crypto.randomUUID();
  const grant = participantFor(
    token,
    JSON.stringify([
      {
        name: "reviewer",
        channel: "docs",
        tasks: true,
        sha256: createHash("sha256").update(token).digest("hex"),
      },
    ])
  );
  if (!grant) {
    throw new Error("no task grant");
  }
  const post = async (path: string, target = grant.path) =>
    await participantRequest(
      new Request(`https://example.com/api/board/${path}`, {
        method: "POST",
        body: JSON.stringify({ channel: target }),
      }),
      grant
    );
  const operations = ["claim", "renew", "release", "complete", "fail"];
  for (const result of await Promise.all(
    operations.map(async (op) => await post(`tasks/21/${op}`))
  )) {
    expect(result).toBeInstanceOf(Request);
  }
  expect(await post("tasks/claim")).toBeInstanceOf(Request);
  expect(await post("tasks/claim", "workspace/other")).toBeInstanceOf(Response);
  const forbidden = [
    "tasks",
    "tasks/21/assign",
    "tasks/21/cancel",
    "messages/21/labels",
    "native/watchers",
  ];
  for (const result of await Promise.all(
    forbidden.map(async (path) => await post(path))
  )) {
    expect(result).toBeInstanceOf(Response);
  }
});

test("managed Board's native route requires this deployment and the SDK's exact audience", () => {
  const claims = {
    iss: "https://oidc.vercel.com/team",
    sub: "project",
    project_id: "prj_example",
    deployment_id: "dpl_example",
    environment: "preview",
  };
  const audience = "https://deployment/api/board/native";
  const policy = (data: unknown) =>
    deploymentPolicy(
      `.${Buffer.from(JSON.stringify(data)).toString("base64url")}.`,
      audience
    );
  expect(policy(claims).claims.deployment_id).toEqual(["dpl_example"]);
  expect(policy(claims).audiences).toEqual([
    "https://deployment/api/board/native",
  ]);
  expect(() => policy({ ...claims, iss: "https://other.example" })).toThrow();
  expect(() => policy({ ...claims, deployment_id: undefined })).toThrow();
});

const address = (input: Parameters<typeof threadAddress>[0]) =>
  threadAddress(input, "board");
test("participant sessions never share a trusted thread, another sender or another thread", () => {
  const first = address({ thread: "21", participant: "outside" });
  expect(first).toBe(address({ thread: "21", participant: "outside" }));
  expect(first).not.toBe(address({ thread: "21" }));
  expect(first).not.toBe(address({ thread: "22", participant: "outside" }));
  expect(first).not.toBe(address({ thread: "21", participant: "other" }));
});

test("a shared worker credential cannot merge EVE memory across boards, workspaces, agents or threads", () => {
  const destination = {
    workspace: crypto.randomUUID(),
    agentId: crypto.randomUUID(),
    userId: "first",
    membershipId: "one",
  };
  const delivery = { thread: "23", destination };
  const caller = {
    principalType: "service",
    principalId: "board",
    authenticator: "chatjs-board-threads",
    attributes: {},
  };
  const scope = (key: string) => {
    const current = threadIdentity(caller, key);
    return byPrincipal({
      abortSignal: new AbortController().signal,
      session: { id: "session", auth: { current, initiator: current } },
      channel: { kind: "channel:board-threads", metadata: {} },
    });
  };
  const original = threadAddress(delivery, "alpha");
  expect(
    threadAddress(
      {
        ...delivery,
        destination: { ...destination, userId: "second", membershipId: "two" },
      },
      "alpha"
    )
  ).toBe(original);
  const addresses = [
    original,
    threadAddress(delivery, "beta"),
    threadAddress({ ...delivery, thread: "24" }, "alpha"),
    threadAddress(
      {
        ...delivery,
        destination: { ...destination, workspace: crypto.randomUUID() },
      },
      "alpha"
    ),
    threadAddress(
      {
        ...delivery,
        destination: { ...destination, agentId: crypto.randomUUID() },
      },
      "alpha"
    ),
  ];
  expect(new Set(addresses.map(scope)).size).toBe(addresses.length);
  const runtime = { ...caller, principalType: "runtime", issuer: "vercel" };
  expect(threadIdentity(runtime, original)).toBe(runtime);
});
