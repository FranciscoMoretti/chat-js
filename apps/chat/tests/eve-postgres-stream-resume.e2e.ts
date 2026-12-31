import { createClient } from "@world-postgres-test/dist/drizzle/index.js";
import { createStreamer } from "@world-postgres-test/dist/streamer.js";

import { Pool } from "pg";
import { afterAll, expect, test, vi } from "vitest";

import { env } from "../lib/env";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(env.DATABASE_URL);
const pool = new Pool({ connectionString: env.DATABASE_URL, max: 3 });
// Use the provider's Drizzle client even when the app has a separate install.
const streamer = createStreamer(pool, createClient(pool));
const runId = `resume-fixture-${crypto.randomUUID()}`;
afterAll(async () => {
  await streamer.close();
  await pool.query(
    "DELETE FROM workflow.workflow_stream_chunks WHERE run_id = $1",
    [runId]
  );
  await pool.end();
});
const encoder = new TextEncoder();

const fixture = async (
  values: readonly string[],
  closed = true,
  name: string = crypto.randomUUID()
): Promise<string> => {
  /* oxlint-disable eslint/no-await-in-loop -- Stream chunks must be appended in fixture order to assert exact replay content. */
  for (const value of values) {
    await streamer.streams.write(runId, name, encoder.encode(value));
  }
  /* oxlint-enable eslint/no-await-in-loop */
  if (closed) {
    await streamer.streams.close(runId, name);
  }
  return name;
};

// pg accepts both raw SQL and prepared query objects. The spy infers only
// the last overload of Pool.query.
const queryText = (query: string | { text: string }) =>
  typeof query === "string" ? query : query.text;

const read = async (name: string, index: number) => {
  const stream = await streamer.streams.get(runId, name, index);
  const result: string[] = [];
  for await (const chunk of stream) {
    result.push(new TextDecoder().decode(chunk));
  }
  return result;
};

test("resume excludes consumed payloads in SQL, including an at-tail read", async () => {
  const name = await fixture([
    "x".repeat(100_000),
    "y".repeat(100_000),
    "suffix",
  ]);
  const querySpy = vi.spyOn(pool, "query");
  expect(await read(name, 2)).toEqual(["suffix"]);
  const selected = querySpy.mock.calls
    .map(([query]) => queryText(query))
    .filter((query) => query.startsWith("select"));
  querySpy.mockRestore();
  const payloadReads = selected.filter(
    (query) => query.includes('"data"') && query.includes("order by")
  );
  // The initial query returns empty bytes for skipped chunks. Concurrent
  // notifications may also fetch bounded ranges of new chunks.
  const resumeReads = payloadReads.filter(
    (query) => !query.includes('"id" between')
  );
  expect(resumeReads.length).toBeGreaterThan(0);
  for (const query of resumeReads) {
    expect(query).toMatch(/count\(\*\) filter.*over.*else ''::bytea/isu);
  }
  await streamer.streams.write(runId, name, encoder.encode("after EOF"));
  expect(await read(name, 3)).toEqual([]);
  expect(await read(name, 4)).toEqual([]);
});

test("zero, relative-tail, and empty streams preserve their sequences", async () => {
  const name = await fixture(["one", "two", "three"]);
  expect(await read(name, 0)).toEqual(["one", "two", "three"]);
  expect(await read(name, -1)).toEqual(["three"]);
  expect(await read(name, -20)).toEqual(["one", "two", "three"]);
  expect(await read(await fixture([]), 0)).toEqual([]);
});

test("a resumed live stream delivers appended chunks once and terminates at EOF", async () => {
  const name = await fixture(["consumed"], false);
  const stream = await streamer.streams.get(runId, name, 1);
  const reader = stream.getReader();
  try {
    const next = reader.read();
    await streamer.streams.write(runId, name, encoder.encode("new"));
    const nextChunk = await next;
    expect(new TextDecoder().decode(nextChunk.value)).toBe("new");
    await streamer.streams.close(runId, name);
    const completedRead = await reader.read();
    expect(completedRead.done).toBe(true);
  } finally {
    await reader.cancel();
  }
});

test("a future cursor skips new chunks until its absolute index is reached", async () => {
  const name = await fixture(["zero"], false);
  const stream = await streamer.streams.get(runId, name, 3);
  const reader = stream.getReader();
  try {
    const next = reader.read();
    await streamer.streams.write(runId, name, encoder.encode("one"));
    await streamer.streams.write(runId, name, encoder.encode("two"));
    await streamer.streams.write(runId, name, encoder.encode("three"));
    const nextChunk = await next;
    expect(new TextDecoder().decode(nextChunk.value)).toBe("three");
    await streamer.streams.close(runId, name);
    const completedRead = await reader.read();
    expect(completedRead.done).toBe(true);
  } finally {
    await reader.cancel();
  }
});
