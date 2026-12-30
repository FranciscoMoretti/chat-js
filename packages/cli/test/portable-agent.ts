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

export const testPortableAgent = (root: string, cli: string) => {
  it("one authored EVE agent survives attaching, replacing and removing the web app", async () => {
    const original = path.join(root, "research");
    await mkdir(original);
    await writeFile(
      path.join(original, "package.json"),
      JSON.stringify({ type: "module", dependencies: { eve: "1.10.0" } })
    );
    const entry = `import { defineAgent } from "eve";
export default defineAgent({model:"openai/gpt-5-mini", reasoning:"high", approval: ({toolName})=>toolName==="cite"?"denied":undefined});
`;
    const files = {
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
import { agentOptions } from "./agent.config.ts";
import cite from "./agent/tools/cite";
assert.equal(await cite.execute({title:"Paper"}),"Source: Paper");
assert.equal(agentOptions.model,"openai/gpt-5-mini");
assert.equal(agentOptions.reasoning,"high");
assert.equal(agentOptions.approval({toolName:"cite"}),"denied");`,
      ]);
      await run(dest, [
        "node",
        "--input-type=module",
        "-e",
        `import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const info=JSON.parse(execFileSync(process.execPath,["node_modules/eve/bin/eve.js","info","--json"],{encoding:"utf-8"}));
assert.equal(info.diagnostics.errors,0);
assert.ok(info.tools.includes("cite"));
assert.ok(info.skills.includes("literature-review"));`,
      ]);
      if (app !== "none") {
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
