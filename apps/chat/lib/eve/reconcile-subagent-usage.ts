import { Client } from "eve/client";
import {
  advanceEveSubagentUsageCursor,
  getEveSubagent,
  listEveSubagents,
} from "@/lib/db/eve-subagents";
import { getEveConnectionOptions } from "./connection-options";
import { readUsageStream } from "./usage-stream";
import { ingestEveUsage } from "./usage";
import { tryEveAccountingWrite } from "./accounting-log";

/**
 * Settle native descendants before admission or erasing a root session.
 * @param {string} ownerId - Owner whose child sessions and billing cursors are reconciled.
 * @param {string} sessionId - Root session binding required for every discovered descendant.
 * @param {boolean} replayUnpriced - Replay from the beginning instead of each saved child cursor.
 * @returns {Promise<boolean>} Whether every visited child has resolved usage; unresolved children keep their cursors.
 */
const reconcileEveSubagentUsage = async (
  ownerId: string,
  sessionId: string,
  replayUnpriced = false
): Promise<boolean> => {
  const client = new Client(getEveConnectionOptions(ownerId));
  let unresolved = false;
  const descendants = await listEveSubagents(ownerId, sessionId);
  const discovered = new Set(descendants.map((child) => child.sessionId));
  for (const child of descendants) {
    if (child.rootSessionId !== sessionId) {
      throw new Error("Delegated usage requires an owned root binding.");
    }
    let childUnresolved = false;
    // oxlint-disable-next-line eslint/no-await-in-loop -- Each stream can register new descendants for the current sweep.
    const childIndex = await readUsageStream(
      client.sessions.attach(child.sessionId),
      { cursor: child.usageStreamIndex, replayUnpriced, kind: "child" },
      async (event) => {
        if (
          !(await ingestEveUsage(ownerId, child.sessionId, event, {
            sessionId,
            turnId: child.rootTurnId,
          }))
        ) {
          childUnresolved = true;
        }
        if (
          event.type === "child.opened" &&
          event.data.stream ===
            `/eve/v1/session/${encodeURIComponent(event.data.sessionId)}/stream` &&
          !discovered.has(event.data.sessionId)
        ) {
          const nested = await getEveSubagent(ownerId, event.data.sessionId);

          if (nested === null || nested.rootSessionId !== sessionId) {
            throw new Error("Delegated usage requires an owned root binding.");
          }
          discovered.add(nested.sessionId);
          descendants.push(nested);
        }
      }
    );
    if (childUnresolved) {
      unresolved = true;
    } else if (childIndex > child.usageStreamIndex) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Discover and settle descendants before their durable cursor advances; each of four workers must finish its read and observe shared failure before scheduling another.
      await tryEveAccountingWrite(
        { ownerId, sessionId: child.sessionId },
        "cursor",
        async () => {
          await advanceEveSubagentUsageCursor(
            ownerId,
            child.sessionId,
            childIndex
          );
        }
      );
    }
  }
  return !unresolved;
};

export { reconcileEveSubagentUsage };
