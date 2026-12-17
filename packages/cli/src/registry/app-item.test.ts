import { expect, test } from "bun:test";
import { rejects } from "node:assert/strict";
import { applications } from "../../../registry/applications";
import { registryResolution } from "./resolution-context";
import { readAppItem } from "./app-item";
import type { RegistryItem } from "shadcn/schema";

const source = "https://registry.example/r/finder.json";
const item = (name: string, metadata: unknown): RegistryItem => ({
  name,
  type: "registry:item",
  meta: { chatjs: metadata },
});
const selector = (board: string) =>
  item("finder", {
    id: "finder",
    kind: "plugin",
    integrations: { board },
  });
const integration = (id: string, requiresHost: string) =>
  item("threads", {
    contractVersion: 3,
    kind: "plugin",
    id,
    requiresHost,
  });
const resolve = async (entry: RegistryItem, concrete?: RegistryItem) => {
  const records = new Map([[source, entry]]);
  if (concrete) {
    records.set("https://registry.example/r/threads.json", concrete);
  }
  return await registryResolution.run(
    records,
    async () => await readAppItem(source, ".", applications.board)
  );
};

test("a public item URL selects a sibling and replays its pinned payload without another lookup", async () => {
  const concrete = integration("finder", "board");
  const result = await resolve(selector("threads"), concrete);
  expect(result).toEqual(concrete);
  expect(await resolve(result)).toEqual(result);
  await rejects(
    registryResolution.run(
      new Map([[source, selector("threads")]]),
      async () => await readAppItem(source, ".", applications.chat)
    ),
    /no integration for Chat/u
  );
});

test("reject redirects, selector side effects, chained selectors and mismatched descriptors", async () => {
  await rejects(resolve(selector("../threads")), /Invalid string/u);
  await rejects(
    resolve({
      ...selector("threads"),
      registryDependencies: ["@unrelated/code"],
    }),
    /metadata-only/u
  );
  for (const invalid of [
    selector("next"),
    integration("other", "board"),
    integration("finder", "conversation"),
  ]) {
    // eslint-disable-next-line no-await-in-loop -- Exercise each independent named fixture in order.
    await rejects(
      resolve(selector("threads"), invalid),
      /must provide plugin finder with requiresHost "board"/u
    );
  }
});
