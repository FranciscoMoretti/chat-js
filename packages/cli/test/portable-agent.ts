import { expect, it } from "bun:test";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

const capabilities = {
  "instructions/research.ts": `import { defineInstructions } from "eve/instructions";
export default defineInstructions({ content: "Cite every claim." });
`,
  "skills/literature-review/SKILL.md":
    "---\nname: literature-review\ndescription: Review research papers.\n---\nCompare results.\n",
  "lib/cite.ts":
    'export const cite = (title: string) => ["Source:", title].join(" ");\n',
  "tools/cite.ts": `import { defineTool } from "eve/tools";
import { cite } from "../lib/cite";
export default defineTool({
  description: "Format a citation.",
  inputSchema: {type:"object",properties:{title:{type:"string"}},required:["title"]},
  execute: ({title})=>cite(String(title)),
});
`,
  "connections/papers.ts": `import { defineMcpClientConnection } from "eve/connections";
export default defineMcpClientConnection({url:"https://papers.example.com/mcp", description:"Research catalog"});
`,
};

export const testPortableAgent = (
  root: string,
  cli: string,
  channelUrl: string
) => {
  it.each(["chat", "board"])(
    "a fresh %s supplies an agent without importing its host",
    async (app) => {
      const name = `fresh-${app}`;
      await run(root, ["node", cli, "create", name, "--app", app, "--yes"]);
      const src = path.join(root, name);
      const tool = "agent/tools/cite.ts";
      await mkdir(path.join(src, "agent/tools"), { recursive: true });
      await writeFile(
        path.join(src, tool),
        capabilities["tools/cite.ts"].replace(
          'import { cite } from "../lib/cite";',
          capabilities["lib/cite.ts"]
        )
      );
      const target = `${name}-standalone`;
      await run(root, [
        "node",
        cli,
        "create",
        target,
        "--app",
        "none",
        "--yes",
        "--from-agent",
        name,
      ]);
      await run(path.join(root, target), ["bun", "run", "agent:info"]);
      expect(await Bun.file(path.join(root, target, tool)).exists()).toBe(true);
      expect(
        await Bun.file(
          path.join(root, target, "agent/lib", app, "model.ts")
        ).exists()
      ).toBe(false);
    }
  );

  it("one authored EVE agent survives attaching, replacing and removing the web app", async () => {
    const original = path.join(root, "research");
    await mkdir(original);
    await writeFile(
      path.join(original, "package.json"),
      JSON.stringify({ type: "module", dependencies: { eve: "1.33.0" } })
    );
    const entry = `import { defineAgent } from "eve";
export default defineAgent({model:"openai/gpt-5-mini", reasoning:"high", limits:{sessionUsage:()=>true}, approval: ({toolName})=>toolName==="cite"?"denied":undefined});
`;
    const memory = `import { defineMemory } from "eve/memory";
import { byPrincipal } from "eve/memory/scope";
export default defineMemory({scope: byPrincipal, provider: { recall: {"turn.started": async () => null} }});
`;
    const files = {
      "memory/profile.ts": memory,
      "agent.ts": entry,
      ...capabilities,
      "tools/cite.test.ts": "throw Error('fixture must stay local');",
    };
    await Promise.all(
      Object.entries(files).map(async ([file, text]) => {
        const target = path.join(original, "agent", file);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, text);
      })
    );
    const create = async (name: string, app: string, source: string) => {
      await run(root, [
        "node",
        cli,
        "create",
        name,
        "--yes",
        "--app",
        app,
        "--from-agent",
        source,
      ]);
      const dest = path.join(root, name);
      await Promise.all(
        Object.entries(capabilities).map(async ([file, text]) => {
          expect(await readFile(path.join(dest, "agent", file), "utf-8")).toBe(
            text
          );
        })
      );
      expect(
        await Bun.file(path.join(dest, "agent/tools/cite.test.ts")).exists()
      ).toBe(false);
      expect(
        await Bun.file(path.join(dest, "agent/lib/chat/model.ts")).exists()
      ).toBe(app === "chat");
      expect(
        await Bun.file(path.join(dest, "agent/lib/board/model.ts")).exists()
      ).toBe(app === "board");
      const slot = await readFile(
        path.join(dest, "agent/memory/profile.ts"),
        "utf-8"
      );
      expect(slot.match(/privateMemory\(/gu)).toHaveLength(1);
      expect(
        await readFile(path.join(original, "agent/memory/profile.ts"), "utf-8")
      ).toBe(memory);
      const recipe = await readFile(
        path.join(dest, "chatjs/agent-recipe.json"),
        "utf-8"
      );
      expect(recipe).not.toContain("Cite every claim.");
      expect(recipe).not.toContain('"approval": "never"');
      await run(dest, [
        "bun",
        "-e",
        `import assert from "node:assert/strict";
${app === "none" ? 'import agentOptions from "./agent/agent.ts";' : 'import {agentOptions} from "./agent/options.ts";'}
import cite from "./agent/tools/cite";
import profile from "./agent/memory/profile";
const identity = { principalType:"user", principalId:"same", authenticator:"chatjs-gateway", issuer:"chatjs", attributes:{} };
const scope = (kind) => profile.scope({session:{auth:{current:identity,initiator:identity}},channel:{kind}});
assert.ok(await scope("channel:eve"));
assert.equal(await scope("channel:board-threads"),null);
assert.equal(await scope("channel:slack"),null);
assert.equal(await cite.execute({title:"Paper"}),"Source: Paper");
assert.equal(agentOptions.model,"openai/gpt-5-mini");
assert.equal(agentOptions.reasoning,"high");
assert.equal(agentOptions.limits.sessionUsage(),true);
${app === "board" ? 'const { default: worker } = await import("./agent/agent.ts"); assert.equal(worker.limits.sessionUsage(),true);' : ""}
assert.equal(agentOptions.approval({toolName:"cite"}),"denied");`,
      ]);
      await run(dest, [
        "node",
        "--input-type=module",
        "-e",
        `import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const config=JSON.parse(execFileSync(process.execPath,[${JSON.stringify(cli)},"config"],{encoding:"utf-8"}));
assert.equal(config.installation.app.kind, ${JSON.stringify(app)});
assert.equal(config.installation.infrastructure.target, "vercel");
if (config.installation.app.kind !== "none") {
  assert.ok(Array.isArray(config.installation.plugins));
  assert.ok(Array.isArray(config.installation.tools));
  assert.ok(config.installation.infrastructure.storage);
}
const info=JSON.parse(execFileSync(process.execPath,["node_modules/eve/bin/eve.js","info","--json"],{encoding:"utf-8"}));
assert.equal(info.diagnostics.errors,0);
assert.ok(info.tools.includes("cite"));
assert.ok(info.skills.includes("literature-review"));`,
      ]);
      if (app !== "none") {
        const sample = await readFile(path.join(dest, ".env.example"), "utf-8");
        expect(sample).toContain("AUTH_GITHUB_ID=");
        if (app === "board") {
          expect(sample).not.toContain("BOARD_DATABASE_URL");
          expect(sample).not.toContain("CRON_SECRET");
        }
        expect(sample).not.toMatch(
          /AUTH_GOOGLE_ID|VERCEL_APP_CLIENT_ID|EVE_SANDBOX_IMAGE_TAG/u
        );
        const keys = sample
          .split("\n")
          .filter((line) => /^[A-Z_]+=/u.test(line))
          .map((line) => line.split("=")[0]);
        expect(new Set(keys).size).toBe(keys.length);
        expect(
          await Bun.file(path.join(dest, "integrations/models.ts")).exists()
        ).toBe(false);
        await run(dest, ["bun", "run", "test:types"]);
      }
      return dest;
    };
    await run(root, [
      "node",
      cli,
      "create",
      "interactive-agent",
      "--yes",
      "--app",
      "none",
      "--agent-config",
      '{"approval":"always"}',
    ]);
    expect(
      run(root, [
        "node",
        cli,
        "create",
        "unattended-app",
        "--yes",
        "--app",
        "board",
        "--from-agent",
        "interactive-agent",
      ])
    ).rejects.toThrow("runs unattended");
    expect(
      await Bun.file(path.join(root, "unattended-app/package.json")).exists()
    ).toBe(false);
    const chat = await create("research-chat", "chat", original);
    const board = await create("research-board", "board", chat);
    const standalone = await create("research-worker", "none", board);
    await run(root, [
      "node",
      cli,
      "create",
      "research-replay",
      "--yes",
      "--recipe",
      path.join(standalone, "chatjs/agent-recipe.json"),
      "--from-agent",
      board,
    ]);
    expect(
      await readFile(
        path.join(root, "research-replay/agent/tools/cite.ts"),
        "utf-8"
      )
    ).toBe(capabilities["tools/cite.ts"]);
    // Attach the actual native distribution, then reuse its authored agent.
    const eve = ["node", "node_modules/eve/bin/eve.js"];
    await run(standalone, [...eve, "add", channelUrl, "--yes", "--skip-setup"]);
    const rootEntry = path.join(standalone, "agent/agent.ts");
    const binding = `import { defineAgent } from "eve";
import { agentOptions } from "./options";
import { withBoardThreads } from "./lib/board-threads/standalone";
import { research } from "./lib/research";
export const board = withBoardThreads(agentOptions, research);
export default defineAgent(board.agent);
`;
    const entrySource = await readFile(rootEntry, "utf-8");
    const optionsSource = entrySource
      .replace('import { defineAgent } from "eve";', "")
      .replace("export default defineAgent(", "export const agentOptions = (");
    await writeFile(
      path.join(standalone, "agent/options.ts"),
      optionsSource.replace("= (", "= ").replace(/\);\s*$/u, ";")
    );
    await writeFile(rootEntry, binding);
    const behavior = "agent/lib/research.ts";
    const authored = 'export const research = {tools: ["cite"]};';
    await writeFile(path.join(standalone, behavior), authored);
    await run(standalone, [...eve, "info", "--json"]);
    const attached = await create("research-reattached", "chat", standalone);
    expect(await readFile(path.join(attached, behavior), "utf-8")).toBe(
      authored
    );
    await Promise.all(
      [
        "agent/channels/board-threads.ts",
        "agent/lib/board-threads/standalone.ts",
        "agent/lib/session/session-policy.ts",
      ].map(async (file) => {
        expect(await Bun.file(path.join(attached, file)).exists()).toBe(false);
      })
    );
    expect(await readFile(rootEntry, "utf-8")).toBe(binding);
    await writeFile(rootEntry, `${binding}\nconsole.log("custom");`);
    expect(create("custom-binding", "chat", standalone)).rejects.toThrow(
      "Custom Board binding"
    );
    await writeFile(rootEntry, binding);
    await writeFile(
      path.join(standalone, "agent/lib/board-threads/connection.ts"),
      "// custom auth"
    );
    expect(create("edited-channel", "none", standalone)).rejects.toThrow(
      "connection.ts changed"
    );
    await writeFile(
      path.join(board, "agent/lib/cite.ts"),
      "export const cite = () => 'changed';"
    );
    expect(
      run(root, [
        "node",
        cli,
        "create",
        "changed-replay",
        "--yes",
        "--recipe",
        path.join(standalone, "chatjs/agent-recipe.json"),
        "--from-agent",
        board,
      ])
    ).rejects.toThrow("unchanged original");
    expect(await readFile(path.join(original, "agent/agent.ts"), "utf-8")).toBe(
      entry
    );
  }, 300_000);
};
