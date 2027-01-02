import { expect, test } from "bun:test";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { readPortableAgent, installPortableAgent } from "./portable-agent";
import {
  boardEntry,
  nativeOptions,
  portableDefaults,
} from "./portable-options";
import { writeAgentConfiguration } from "./agent-configuration";
import { requireTemplateDir } from "./template-directory";

const withAgent = async (check: (root: string) => Promise<void>) => {
  const root = await mkdtemp(path.join(tmpdir(), "portable-eve-"));
  try {
    await cp(path.join(requireTemplateDir("agent"), "scaffold"), root, {
      recursive: true,
    });
    await writeAgentConfiguration(root, {});
    await mkdir(path.join(root, "agent/tools"));
    await check(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

test("an agent cannot silently inherit application imports or outside files", async () => {
  await withAgent(async (root) => {
    const tool = path.join(root, "agent/tools/cite.ts");
    await writeFile(tool, 'import { db } from "../../lib/db";');
    expect(readPortableAgent(root)).rejects.toThrow("application imports");
    await writeFile(tool, 'export { db } from "@/lib/db";');
    expect(readPortableAgent(root)).rejects.toThrow("move the integration");
    await symlink(
      path.join(root, "agent/agent.ts"),
      path.join(root, "agent/options.ts")
    );
    expect(readPortableAgent(root)).rejects.toThrow("symlink");
  });
});

test("an agent import rejects custom channel authentication and dynamic root models", async () => {
  await withAgent(async (root) => {
    await writeFile(
      path.join(root, "agent/channels/eve.ts"),
      "export default customAuth()"
    );
    expect(readPortableAgent(root)).rejects.toThrow("authentication");
    await writeFile(
      path.join(root, "agent/agent.ts"),
      'import { defineAgent } from "eve"; export default defineAgent({model:resolve()});'
    );
    await rm(path.join(root, "agent/channels/eve.ts"));
    expect(readPortableAgent(root)).rejects.toThrow("self-contained");
  });
});

test("installation keeps developer source local, and detects collisions and edited bindings", async () => {
  await withAgent(async (root) => {
    const tool = "agent/tools/cite.ts";
    await writeFile(path.join(root, tool), "export const source = 1;");
    await writeFile(path.join(root, "agent/.env.local"), "SECRET=private");
    await writeFile(path.join(root, "agent/AGENTS.md"), "local only");
    const input = await readPortableAgent(root);
    expect([...input.files.keys()]).toEqual([tool]);
    await withAgent(async (target) => {
      const conflict = path.join(target, tool);
      await writeFile(conflict, "existing");
      expect(installPortableAgent(target, input)).rejects.toThrow(tool);
      expect(await readFile(conflict, "utf-8")).toBe("existing");
      await rm(conflict);
      const portable = await installPortableAgent(target, input);
      await mkdir(path.join(target, "chatjs"));
      await writeFile(
        path.join(target, "chatjs/agent-recipe.json"),
        JSON.stringify({ portable })
      );
      await writeFile(conflict, "export const source = 2;");
      const edited = await readPortableAgent(target);
      expect(edited.files.get(tool)).toContain("source = 2");
      expect(edited.digest).not.toBe(input.digest);
      await writeFile(path.join(target, "agent/channels/eve.ts"), "changed");
      expect(readPortableAgent(target)).rejects.toThrow(
        "Host file agent/channels/eve.ts changed"
      );
    });
  });
});

test("workflow storage follows the destination without exporting the old deployment", async () => {
  await withAgent(async (root) => {
    const file = path.join(root, "agent/agent.ts");
    const defaults = await readFile(file, "utf-8");
    const original = await readPortableAgent(root);
    const withWorkflow = defaults.replace(
      "model:",
      "experimental: { workflow: { world: '@workflow/world-postgres' } }, model:"
    );
    expect(withWorkflow).not.toBe(defaults);
    await writeFile(file, withWorkflow);
    const next = await readPortableAgent(root);
    expect(next.digest).toBe(original.digest);
    await withAgent(async (target) => {
      await installPortableAgent(target, next);
      expect(
        await readFile(path.join(target, "agent/agent.ts"), "utf-8")
      ).not.toContain("world-postgres");
    });
    await writeFile(
      file,
      withWorkflow.replace("@workflow/world-postgres", "custom")
    );
    expect(readPortableAgent(root)).rejects.toThrow("custom workflows");
  });
});

test("portable Board entry accepts reordered imports and rejects extra execution or changed bindings", () => {
  const source = `import {agentOptions} from './options'
 import {withBoardThreads} from './lib/board-threads/standalone'
 import {defineAgent} from 'eve'
 export const board=withBoardThreads(agentOptions)
 export default defineAgent(board.agent)`;
  expect(boardEntry(source)).toBe(true);
  expect(boardEntry(source.replace("from 'eve'", "from 'other'"))).toBe(false);
  expect(
    boardEntry(source.replace("{defineAgent}", "custom, {defineAgent}"))
  ).toBe(false);
  expect(
    boardEntry(source.replace("agentOptions)", "agentOptions, local)"))
  ).toBe(false);
  expect(boardEntry(source.replace("board.agent", "custom(board.agent)"))).toBe(
    false
  );
  expect(boardEntry(`import "./side-effects";\n${source}`)).toBe(false);
});

test("portable model inheritance needs the installed gateway binding", () => {
  const options =
    "export const agentOptions = { model: gatewayModelDefaults.defaultModel };";
  expect(() =>
    portableDefaults(nativeOptions(options), "test/default")
  ).toThrow("self-contained");
  const bound = nativeOptions(
    `import { gatewayModelDefaults } from "../chatjs/providers/gateway-defaults"; ${options}`
  );
  expect(portableDefaults(bound, "test/default").selection.model).toBe(
    "test/default"
  );
});
