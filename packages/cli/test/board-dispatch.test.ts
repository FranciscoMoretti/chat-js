import { reserveAmbientUsage } from "../../../apps/board/lib/workspace/rate-limit";
import { rejects } from "node:assert/strict";
import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import postgres from "postgres";
import { dispatchBoardWake } from "../../../apps/board/lib/dispatch-wake";

const databaseUrl = process.env.CHATJS_DISPATCH_TEST_DATABASE_URL;

type Database = ReturnType<typeof postgres>;

const databaseTest = (
  name: string,
  run: (
    admin: Database,
    first: Database,
    second: Database,
    schema: string
  ) => Promise<void>
) => {
  test.skipIf(databaseUrl === undefined)(name, async () => {
    if (databaseUrl === undefined) {
      throw new Error("Missing test database");
    }
    const schema = `dispatch_${randomUUID().replaceAll("-", "")}`;
    const admin = postgres(databaseUrl, { max: 1, onnotice() {} });
    const options = {
      connection: { application_name: schema, search_path: schema },
      max: 1,
    };
    const first = postgres(databaseUrl, options);
    const second = postgres(databaseUrl, options);
    try {
      await admin`create schema ${admin(schema)}`;
      await admin`create table ${admin(schema)}."BoardWakeReceipt" ("board" text, "thread" text, "cursor" text, "post" text, "sessionId" text, "deliveryId" text, "routing" jsonb, primary key ("board","thread","cursor"))`;
      await admin`create table ${admin(schema)}."BoardWakeLease" ("board" text, "thread" text, "owner" text not null, "expiresAt" timestamptz not null, primary key ("board","thread"))`;
      await run(admin, first, second, schema);
    } finally {
      await Promise.all([
        first.end({ timeout: 1 }),
        second.end({ timeout: 1 }),
      ]);
      try {
        await admin`drop schema if exists ${admin(schema)} cascade`;
      } finally {
        await admin.end();
      }
    }
  });
};

const recorder =
  (deliveries: string[]) =>
  async ({ key }: { key: string }) => {
    deliveries.push(key);
    await delay(0);
  };

databaseTest(
  "concurrent first wakes, cursor replay and rollback use PostgreSQL across independent callers",
  async (_admin, first, second) => {
    const signal = AbortSignal.timeout(5000);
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
    const wake = dispatchBoardWake(() => first, "board", deliver);
    const another = dispatchBoardWake(() => second, "board", deliver);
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
      () => first,
      "board",
      async () => {
        await Promise.reject(new Error("before acknowledgement"));
      }
    );
    const next = { ...message, key: "3" };
    await rejects(fail(next, signal), /before acknowledgement/u);
    await another(next, signal);
    expect(deliveries.toSorted()).toEqual(["1", "2", "3"]);
  }
);

databaseTest(
  "a wake expiring in the shared pool queue never delivers",
  async (_admin, first) => {
    const reserved = await first.reserve();
    const deliveries: string[] = [];
    const wake = dispatchBoardWake(() => first, "board", recorder(deliveries));
    const message = { thread: "thread", text: "first", key: "expired" };
    try {
      await rejects(wake(message, AbortSignal.timeout(100)), {
        name: "TimeoutError",
      });
    } finally {
      reserved.release();
    }
    await wake({ ...message, key: "next" }, AbortSignal.timeout(1000));
    expect(deliveries).toEqual(["next"]);
  }
);

databaseTest(
  "aborting a stalled receipt insert releases the pool and its uncommitted write",
  async (admin, first, _second, schema) => {
    await first`create function stall_receipt() returns trigger language plpgsql as $$
    begin
      if NEW.cursor = 'blocked' then perform pg_sleep(20); end if;
      return NEW;
    end $$`;
    await first`create trigger stall before insert on "BoardWakeReceipt" for each row execute function stall_receipt()`;
    const deliveries: string[] = [];
    const wake = dispatchBoardWake(() => first, "board", recorder(deliveries));
    const abort = new AbortController();
    const message = { thread: "thread", text: "first", key: "blocked" };
    const attempt = wake(message, abort.signal);
    try {
      const until = Date.now() + 2000;
      const waitUntilBlocked = async (): Promise<void> => {
        const waiting =
          await admin`select 1 from pg_stat_activity where application_name = ${schema} and wait_event = 'PgSleep'`;
        if (waiting.length > 0) {
          return;
        }
        if (Date.now() > until) {
          throw new Error("Receipt did not enter its blocking trigger");
        }
        await delay(10);
        await waitUntilBlocked();
      };
      await waitUntilBlocked();
    } finally {
      abort.abort();
      await rejects(attempt, { name: "AbortError" });
    }
    // The remote accepted "blocked" but its local receipt never committed.
    await first`update "BoardWakeLease" set "expiresAt" = clock_timestamp()`;
    await wake({ ...message, key: "next" }, AbortSignal.timeout(1000));
    expect(deliveries).toEqual(["blocked", "next"]);
    expect(await first`select "cursor" from "BoardWakeReceipt"`).toMatchObject([
      { cursor: "next" },
    ]);
  }
);

databaseTest(
  "remote delivery holds no pool slot and a timed-out owner can be reclaimed",
  async (_admin, first) => {
    const started = Promise.withResolvers<null>();
    const remote = Promise.withResolvers<null>();
    const stalled = dispatchBoardWake(
      () => first,
      "board",
      async () => {
        started.resolve(null);
        await remote.promise;
      }
    );
    const abort = new AbortController();
    const message = { thread: "thread", text: "first", key: "same" };
    const attempt = stalled(message, abort.signal);
    try {
      await started.promise;
      const leases = await first`select "owner" from "BoardWakeLease"`;
      expect(leases.length).toBe(1);
      abort.abort();
      await rejects(attempt, { name: "AbortError" });
      const deliveries: string[] = [];
      await first`update "BoardWakeLease" set "expiresAt" = clock_timestamp()`;
      const retry = dispatchBoardWake(
        () => first,
        "board",
        recorder(deliveries)
      );
      await retry(message, AbortSignal.timeout(1000));
      expect(deliveries).toEqual(["same"]);
    } finally {
      remote.resolve(null);
    }
  }
);

databaseTest(
  "a stale owner cannot finalize a cursor or release its successor",
  async (_admin, first, second) => {
    const family = "Board 'one' \\alpha";
    const message = {
      thread: "thread 'one' \\β",
      text: "first",
      key: "O'Brien",
    };
    const entered = Promise.withResolvers<null>();
    const releaseOld = Promise.withResolvers<null>();
    const old = dispatchBoardWake(
      () => first,
      family,
      async () => {
        entered.resolve(null);
        await releaseOld.promise;
      }
    );
    const oldAttempt = old(message, AbortSignal.timeout(2500));
    await entered.promise;
    await first`update "BoardWakeLease" set "expiresAt" = clock_timestamp()`;
    const replaced = Promise.withResolvers<null>();
    const releaseNew = Promise.withResolvers<null>();
    const fresh = dispatchBoardWake(
      () => second,
      family,
      async () => {
        replaced.resolve(null);
        await releaseNew.promise;
      }
    );
    const newAttempt = fresh(
      { ...message, key: "replacement" },
      AbortSignal.timeout(2500)
    );
    try {
      await replaced.promise;
      releaseOld.resolve(null);
      await rejects(oldAttempt, /lease was reclaimed/u);
      expect(await first`select "cursor" from "BoardWakeReceipt"`).toHaveLength(
        0
      );
      expect(
        await first`select "board", "thread" from "BoardWakeLease"`
      ).toMatchObject([{ board: family, thread: message.thread }]);
    } finally {
      releaseOld.resolve(null);
      releaseNew.resolve(null);
      await newAttempt;
    }
    expect(await first`select "cursor" from "BoardWakeReceipt"`).toMatchObject([
      { cursor: "replacement" },
    ]);
  }
);

databaseTest(
  "replaying a mention cannot redirect its accepted receipt",
  async (_admin, first, second) => {
    const signal = AbortSignal.timeout(5000);
    const destination = {
      workspace: randomUUID(),
      userId: "owner",
      membershipId: "original",
    };
    const accepted = {
      sessionId: "session",
      deliveryId: "delivery",
      address: "workspace",
      operation: "operation",
    };
    const message = {
      thread: "thread",
      key: "mention",
      post: "post",
      text: "original",
      directMention: true,
      destination,
    };
    const wake = dispatchBoardWake(
      () => first,
      "board",
      async () => {
        await delay(0);
        return accepted;
      }
    );
    await wake(message, signal);
    const retry = dispatchBoardWake(
      () => second,
      "board",
      () => {
        throw new Error("duplicate delivery");
      }
    );
    await retry(
      {
        ...message,
        destination: { ...destination, membershipId: "replacement" },
      },
      signal
    );
    expect(await first`select "routing" from "BoardWakeReceipt"`).toMatchObject(
      [
        {
          routing: {
            destination,
            address: accepted.address,
            operation: accepted.operation,
          },
        },
      ]
    );
  }
);

databaseTest(
  "an ambient retry cannot become a direct mention or spend another thread's allowance",
  async (_admin, first) => {
    const signal = AbortSignal.timeout(5000);
    const message = {
      key: "first",
      thread: "42",
      post: "43",
      text: "team question",
      memberProfile: "m-user",
      ambient: true as const,
      directMention: false,
    };
    let calls = 0;
    const wake = dispatchBoardWake(
      () => first,
      "board",
      async () => {
        calls += 1;
        await delay(0);
        return {
          sessionId: "session",
          deliveryId: "delivery",
          address: "address",
          operation: "operation",
        };
      }
    );
    await wake(message, signal);
    await wake({ ...message, directMention: true, ambient: undefined }, signal);
    expect(calls).toBe(1);
    expect(
      await first`select post, routing from "BoardWakeReceipt"`
    ).toMatchObject([
      {
        post: "43",
        routing: {
          ambient: true,
          memberProfile: "m-user",
          operation: "operation",
        },
      },
    ]);
    await first`create table "BoardAgentBudget" ("key" text primary key,"window" timestamptz,"used" int)`;
    const reserve = async (workspace: string, thread: string) => {
      await reserveAmbientUsage(first, workspace, thread);
    };
    await Promise.all([
      reserve("legacy", "42"),
      reserve("legacy", "42"),
      reserve("legacy", "42"),
    ]);
    await first`update "BoardAgentBudget" set used=25 where "key"='ambient:legacy:42:day'`;
    await rejects(reserve("legacy", "42"), /Board usage limit reached/u);
    await reserve("legacy", "43");
    await reserve("other", "42");
    expect(
      await first`select used from "BoardAgentBudget" where "key"='ambient:total'`
    ).toMatchObject([{ used: 5 }]);
  }
);
