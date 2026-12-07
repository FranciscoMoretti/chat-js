import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAppPreset } from "../../../packages/registry/app-preset";
import { readCreateDrafts, resolveBoardDraft } from "./create-drafts";
import { factoryInstallation } from "./create-interfaces";

const gateways = [
  { id: "vercel", title: "Vercel" },
  { id: "openai", title: "OpenAI" },
];
const storage = [
  { id: "memory", title: "Memory" },
  { id: "vercel-blob", title: "Vercel Blob" },
];

void test("Board shares one resolved preset and its editable draft is independent of Chat", () => {
  const board = factoryInstallation({
    gateway: "openai",
    backend: "postgres",
    agent: { reasoning: "low", capabilities: ["tool/glob"] },
    search: false,
    storage: { source: "memory", options: {} },
  });
  const shared = new URLSearchParams({ app: encodeAppPreset(board) });
  const initial = readCreateDrafts(shared, gateways, storage);
  assert.equal(initial.inferredApp, "board");
  assert.deepEqual(initial.board, board);
  assert.equal(initial.chat?.gateway, "vercel");

  shared.set("board", encodeAppPreset(initial.board));
  shared.set(
    "app",
    encodeAppPreset({ gateway: "vercel", plugins: ["feedback"], tools: [] })
  );
  const switched = readCreateDrafts(shared, gateways, storage);
  assert.deepEqual(switched.chat?.plugins, ["feedback"]);
  assert.deepEqual(switched.board, initial.board);

  const managed = {
    ...board,
    app: { ...board.app, backend: "managed" as const },
  };
  assert.equal(resolveBoardDraft(managed).storage, undefined);
  assert.equal(managed.storage?.source, "memory");
});

void test("legacy Board share settings load into the Board draft without changing Chat", () => {
  const query = new URLSearchParams({
    ui: "board",
    boardGateway: "openai",
    boardSearch: "false",
    boardAuth: "google",
    boardBackend: "postgres",
    factoryAgent:
      '{"model":"test/model","reasoning":"low","capabilities":["tool/glob"]}',
  });
  const { board, chat } = readCreateDrafts(query, gateways, storage);
  assert.deepEqual(board.app, {
    kind: "board",
    backend: "postgres",
    agent: {
      model: "test/model",
      reasoning: "low",
      capabilities: ["tool/glob"],
    },
  });
  assert.deepEqual(board.auth, ["google"]);
  assert.deepEqual(board.plugins, []);
  assert.equal(board.gateway, "openai");
  assert.equal(chat?.gateway, "vercel");
});
