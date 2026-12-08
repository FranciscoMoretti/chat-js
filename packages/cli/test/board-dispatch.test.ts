import { rejects } from "node:assert/strict";
import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dispatchBoardWake } from "../../../apps/board/scaffold/integrations/factory/lib/dispatch-wake";

const databaseUrl = process.env.CHATJS_DISPATCH_TEST_DATABASE_URL;

test.skipIf(databaseUrl === undefined)(
  "concurrent first wakes, cursor replay and rollback use PostgreSQL across independent callers",
  async () => {
    if (databaseUrl === undefined) {
      throw new Error("Missing test database");
    }
    const schema = `dispatch_${randomUUID().replaceAll("-", "")}`;
    const admin = postgres(databaseUrl, { max: 1 });
    const first = postgres(databaseUrl, {
      connection: { search_path: schema },
      max: 1,
    });
    const second = postgres(databaseUrl, {
      connection: { search_path: schema },
      max: 1,
    });
    const signal = AbortSignal.timeout(5000);
    try {
      await admin`create schema ${admin(schema)}`;
      await admin`create table ${admin(schema)}."FactoryWakeReceipt" ("board" text, "thread" text, "cursor" text, primary key ("board","thread","cursor"))`;
      const deliveries: string[] = [];
      let activeSession: string | undefined;
      let starts = 0;
      const deliver = async ({ key }: { key: string }) => {
        if (activeSession === undefined) {
          starts += 1;
          await delay(25);
          activeSession = "ready";
        }
        deliveries.push(key);
      };
      const wake = dispatchBoardWake(() => drizzle(first), "board", deliver);
      const another = dispatchBoardWake(
        () => drizzle(second),
        "board",
        deliver
      );
      const message = { thread: "thread", key: "1", text: "first" };
      await Promise.all([
        wake(message, signal),
        another({ ...message, key: "2" }, signal),
      ]);
      expect(starts).toBe(1);
      expect(deliveries.toSorted()).toEqual(["1", "2"]);
      activeSession = undefined;
      await another(message, signal);
      expect(starts).toBe(1);
      const fail = dispatchBoardWake(
        () => drizzle(first),
        "board",
        async () => {
          await Promise.reject(new Error("before acknowledgement"));
        }
      );
      const next = { ...message, key: "3" };
      await rejects(fail(next, signal), /before acknowledgement/u);
      await another(next, signal);
      expect(deliveries.toSorted()).toEqual(["1", "2", "3"]);
    } finally {
      await Promise.all([first.end(), second.end()]);
      try {
        await admin`drop schema if exists ${admin(schema)} cascade`;
      } finally {
        await admin.end();
      }
    }
  }
);
