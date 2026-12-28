import { claimHandle } from "./handles";
import { expect, test } from "bun:test";
import {
  bindHandles,
  bindMemberHandles,
  editMentions,
  hasAgentAlias,
  mentionAt,
  readableMentions,
} from "./mentions";

test("selected mentions bind only the full selected handle, including after a line break", () => {
  const actor = "project:docs+m-ada";
  const draft = "Hi @ada and @adalyn\n@ada";
  const text = bindHandles(draft, new Map([["ada", actor]]));
  expect(text).toBe(`Hi @[${actor}] and @adalyn\n@[${actor}]`);
  expect(
    readableMentions(text, [
      { actor, kind: "person", name: "Ada", handle: "ada" },
    ])
  ).toBe(draft);
  expect(mentionAt("ada@example", 11)).toBeNull();
  expect(mentionAt("hi @Ada", 7)).toEqual({ start: 3, end: 7, query: "ada" });
});

test("workspace handles reserve the agent, normalize names, and never reuse a suffix", () => {
  const taken = new Set(["agent", "fran-2"]);
  expect(claimHandle("Frán", taken)).toBe("fran");
  expect(claimHandle("FRAN", taken)).toBe("fran-3");
  expect(claimHandle("Agent", taken)).toBe("agent-2");
  expect(claimHandle("张", taken)).toBe("member");
  expect(claimHandle("Fran", new Set())).toBe("fran");
});

test("mentions keep the original actor and show the public handle, including old agent replies", () => {
  const profile = "m-fran-example-0123456789abcdef";
  const actor = `workspace+${profile}`;
  const people = [
    {
      actor,
      name: "Fran Example",
      handle: "fran-2",
      kind: "person" as const,
    },
  ];
  expect(readableMentions(`Hi @${profile}!`, people)).toBe("Hi @fran-2!");
  expect(readableMentions(`Hi @[${actor}]`, people)).toBe("Hi @fran-2");
  expect(readableMentions(`Hi @[${actor}]`, [])).toBe("Hi Former member");
  const text =
    "Ask @Fran-2. Keep `@fran-2`, fran@fran-2.com, @fran-2/agent and @fran-22";
  expect(bindHandles(text, new Map([["fran-2", actor]]))).toBe(
    text.replace("@Fran-2", `@[${actor}]`)
  );
});

test("picking a handle never binds examples inside inline or fenced code", () => {
  const code = "`@ada`\n\n```txt\n@ada\n```";
  const text = bindHandles(
    `Hi @ada, try ${code}`,
    new Map([["ada", "workspace+m-ada"]])
  );
  expect(text).toBe(`Hi @[workspace+m-ada], try ${code}`);
});

test("edits preserve unresolved mentions without exposing or confusing actor IDs", () => {
  const actor = "workspace+m-fran-0123456789abcdef";
  const other = "workspace+m-ada-0123456789abcdef";
  const source = `Keep @[Member 1] and @[${actor}] with @[${other}]`;
  const draft = editMentions(source, []);
  expect(draft.text).toBe("Keep @[Member 1] and @[Member 2] with @[Member 3]");
  expect(draft.serialize(draft.text.replace("Keep", "See"))).toBe(
    source.replace("Keep", "See")
  );
  expect(draft.serialize("Only @[Member 3]")).toBe(`Only @[${other}]`);
  const people = [
    { actor, name: "Fran", handle: "fran", kind: "person" as const },
  ];
  const edit = editMentions(source, people);
  expect(edit.text).toBe("Keep @[Member 1] and @fran with @[Member 2]");
  expect(edit.serialize(edit.text)).toBe(source);
  expect(readableMentions(draft.serialize("Hello @[Member 2]"), people)).toBe(
    "Hello @fran"
  );
});

test("Markdown examples and URLs survive mention edits and do not address the agent", () => {
  const actor = "workspace+m-ada-0123456789abcdef";
  const people = [
    { actor, handle: "ada", name: "Ada", kind: "person" as const },
  ];
  const sample = `Try \`@[${
    actor
  }]\` and [profile](https://social.example/@ada) or https://social.example/@ada`;
  const draft = editMentions(sample, people);
  expect(draft.text).toBe(sample);
  expect(draft.serialize(`Hi @ada! ${draft.text}`)).toBe(
    `Hi @[${actor}]! ${sample}`
  );
  expect(hasAgentAlias("~~~md\n@agent\n~~~")).toBe(false);
  expect(hasAgentAlias("[profile](https://social.example/@agent)")).toBe(false);
  expect(hasAgentAlias("Ask @agent!")).toBe(true);
  expect(hasAgentAlias("@agent:status")).toBe(false);
  expect(hasAgentAlias("[Ask @agent](https://example.com)")).toBe(true);
  const source = `[Ask @[${actor}] and \`@ada\`](https://social.example/@ada)`;
  const edit = editMentions(source, people);
  expect(edit.text).toBe("[Ask @ada and `@ada`](https://social.example/@ada)");
  expect(edit.serialize(edit.text)).toBe(source);
});

test("parentheses after a mention do not turn the stored actor into a Markdown link", () => {
  const actor = "workspace+m-ada-0123456789abcdef";
  const people = [
    { actor, name: "Ada", handle: "ada", kind: "person" as const },
  ];
  const source = "Ask @ada(today) or [visit](https://social.example/@ada)";
  const stored = bindHandles(source, new Map([["ada", actor]]));
  expect(stored).toBe(
    `Ask @[${actor}](today) or [visit](https://social.example/@ada)`
  );
  expect(readableMentions(stored, people)).toBe(source);
  expect(readableMentions(stored, [])).toBe(
    "Ask Former member(today) or [visit](https://social.example/@ada)"
  );
  const draft = editMentions(stored, people);
  expect(draft.text).toBe(source);
  expect(draft.serialize(draft.text)).toBe(stored);
});

test("Markdown reference keys are not recipients, even when they look like handles", () => {
  const references =
    "![sample][@agent] [@agent][] [@agent] [Talk to @ada][@agent]\n\n[@agent]: https://example.com";
  const handles = new Map([
    ["agent", "workspace+agent"],
    ["ada", "workspace+ada"],
  ]);
  expect(hasAgentAlias(references)).toBe(false);
  expect(bindHandles(references, handles)).toBe(
    references.replace("@ada", "@[workspace+ada]")
  );
});

test("named agents bind to their stable actor while paused agents keep historical names", () => {
  const agents = [
    {
      actor: "board+agent-developer",
      name: "Developer",
      handle: "developer",
      kind: "agent" as const,
    },
    {
      actor: "board+agent-accountant",
      name: "Accountant",
      handle: "accountant",
      kind: "agent" as const,
      available: false,
    },
  ];
  expect(bindMemberHandles("@developer and @accountant", agents)).toBe(
    "@[board+agent-developer] and @accountant"
  );
  expect(readableMentions("@[board+agent-accountant]", agents)).toBe(
    "@accountant"
  );
});
