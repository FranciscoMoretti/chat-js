import { rm } from "node:fs/promises";
import path from "node:path";
import registryPackage from "../../../registry/package.json";
import { run } from "../run-command";

export const publicInstruction = "Cite every claim.";
export const research = async (cwd: string) => {
  await Bun.write(
    path.join(cwd, "agent/lib/research.ts"),
    `
export const research = { instructions: "${publicInstruction}", tools:["cite"] };
`
  );
  await Bun.write(
    path.join(cwd, "agent/instructions/research.ts"),
    `
import {defineInstructions} from "eve/instructions"
import {research} from "../lib/research"
export default defineInstructions({content:research.instructions})
`
  );
  await Promise.all(
    ["cite", "privateLookup"].map(async (name) => {
      await Bun.write(
        path.join(cwd, "agent/tools", `${name}.ts`),
        `
import {defineTool} from "eve/tools"
export default defineTool({
  description: "${name}",
  inputSchema: {type:"object",properties:{title:{type:"string"}},required:["title"]},
  execute: ({title}) => ({title, hidden: "private-tool-canary"}),
  toModelOutput: ({title}) => ({type:"text",value:"Source: " + String(title)}),
})
`
      );
    })
  );
};

export const installNative = async (cwd: string, env: NodeJS.ProcessEnv) => {
  const url = env.CHATJS_EVE_REGISTRY_URL?.replace("{name}", "board-threads");
  if (url === undefined || url === "") {
    throw new Error("Missing EVE registry");
  }
  const root = path.join(cwd, "agent/agent.ts");
  const original = `
import {defineAgent} from "eve"
import {createOpenAICompatible} from "@ai-sdk/openai-compatible"
const model = createOpenAICompatible({name:"fixture",baseURL:process.env.OPENAI_COMPATIBLE_BASE_URL ?? "http://localhost:1/v1", apiKey:"fixture"})("gpt-5-mini")
const options = { model, modelContextWindowTokens:16384, defaultTools:false }
`;
  const bind = `
import {withBoardThreads} from "./lib/board-threads/standalone"
import {research} from "./lib/research"
export const board = withBoardThreads(options, research)
export default defineAgent(board.agent)
`;
  const versions = registryPackage.devDependencies;
  await Bun.write(
    path.join(cwd, "package.json"),
    JSON.stringify({
      name: "research",
      private: true,
      type: "module",
      devDependencies: { "@types/node": versions["@types/node"] },
      dependencies: {
        eve: versions.eve,
        "@ai-sdk/openai-compatible": versions["@ai-sdk/openai-compatible"],
      },
    })
  );
  await research(cwd);
  await Bun.write(
    path.join(cwd, "agent/channels/eve.ts"),
    `
import {eveChannel} from "eve/channels/eve"
export default eveChannel({auth:[()=>null]})
`
  );
  const eve = async (...args: string[]) => {
    await run(
      cwd,
      ["node", "node_modules/eve/bin/eve.js", ...args],
      undefined,
      env
    );
  };
  const unbound = async () => {
    await Bun.write(root, `${original}export default defineAgent(options)\n`);
    await eve("info", "--json");
  };
  const install = async () => {
    await eve("add", url, "--yes", "--skip-setup");
    await Bun.write(root, original + bind);
    await eve("info", "--json");
  };
  await run(cwd, ["bun", "install", "--ignore-scripts"], undefined, env);
  await unbound();
  await install();
  await rm(path.join(cwd, "agent/channels/board-threads.ts"));
  await rm(path.join(cwd, "agent/lib/session/session-policy.ts"));
  await rm(path.join(cwd, "agent/lib/board-threads"), { recursive: true });
  await unbound();
  await install();
  await run(
    cwd,
    [
      "node",
      Bun.resolveSync("typescript/bin/tsc", import.meta.dir),
      "--noEmit",
      "--skipLibCheck",
      "--strict",
      "--module",
      "preserve",
      "--target",
      "esnext",
      "--types",
      "node",
      "agent/channels/board-threads.ts",
      "agent/tools/cite.ts",
    ],
    undefined,
    env
  );
};
