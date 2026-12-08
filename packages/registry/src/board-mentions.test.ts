import { expect, test } from "bun:test";
import { mentionsFactory } from "../../../apps/board/scaffold/integrations/factory/agent/lib/mentions";

test("only prose mentions of the Factory actor, its project or @agent request a reply", () => {
  const actor = "vercel:project:123";
  const matches = (text: string) => mentionsFactory(text, actor, "factory-v2");
  for (const text of [
    "cc @[vercel:project:123]",
    "Hey @agent!",
    "@Factory-V2, help",
  ]) {
    expect(matches(text)).toBe(true);
  }
  for (const text of [
    "@[vercel:project:123+someone]",
    "@agent-b",
    "@agent/person",
    "@other/agent",
    "person@agent.example",
    "`@agent`",
    "```\n@[vercel:project:123]\n```",
  ]) {
    expect(matches(text)).toBe(false);
  }
});
