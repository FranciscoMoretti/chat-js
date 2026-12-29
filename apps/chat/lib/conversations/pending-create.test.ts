import { describe, expect, it, vi } from "vitest";
import {
  hasPendingCreation,
  moveRejectedContextCreation,
  prepareCreation,
  readCreation,
  readCreationFollowUp,
  saveCreationFollowUp,
} from "./pending-create";

// A rejected draft was created with Projects installed, regardless of the starter preset.
vi.mock("@/chatjs/generated/installed", () => ({
  nativeToolControls: [],
  hasProjectSelection: true,
}));

const storageFixture = (): Pick<
  Storage,
  "getItem" | "removeItem" | "setItem"
> => {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    removeItem: (key: string): void => {
      entries.delete(key);
    },
    setItem: (key: string, value: string): void => {
      entries.set(key, value);
    },
  };
};

describe("rejected project draft recovery", () => {
  it("moves the exact model and message to a fresh ordinary operation", () => {
    const storage = storageFixture();
    const projectId = crypto.randomUUID();
    const context = {
      key: `project:${projectId}`,
      label: "project",
    };
    const original = prepareCreation(
      storage,
      "owner",
      [
        { text: "Keep my message", type: "text" },
        {
          data: "/api/files/abcdefghijklmnopqrstuvwx.png",
          filename: "square.png",
          mediaType: "image/png",
          type: "file",
        },
      ],
      "chosen-model",
      { context },
      undefined,
      { projectId }
    );
    saveCreationFollowUp(storage, "owner", "And next month too", { context });
    const next = moveRejectedContextCreation(
      storage,
      "owner",
      context,
      original.operationId
    );
    expect(next).toMatchObject({
      message: original.message,
      modelId: original.modelId,
    });
    expect(next.operationId).not.toBe(original.operationId);
    expect(next.projectId).toBeUndefined();
    expect(readCreation(storage, "owner", next)).toEqual(next);
    expect(readCreation(storage, "owner", { context })).toBeUndefined();
    expect(readCreationFollowUp(storage, "owner", next)).toBe(
      "And next month too"
    );
    expect(readCreationFollowUp(storage, "owner", { context })).toBe("");
  });
  it("preserves both requests if another root draft exists", () => {
    const storage = storageFixture();
    const projectId = crypto.randomUUID();
    const context = {
      key: `project:${projectId}`,
      label: "project",
    };
    const ordinary = prepareCreation(storage, "owner", "Other message");
    const original = prepareCreation(
      storage,
      "owner",
      "Project message",
      undefined,
      { context },
      undefined,
      { projectId }
    );
    const next = moveRejectedContextCreation(
      storage,
      "owner",
      context,
      original.operationId
    );
    expect(readCreation(storage, "owner", ordinary)).toEqual(ordinary);
    expect(readCreation(storage, "owner", next)).toEqual(next);
    expect(() =>
      moveRejectedContextCreation(
        storage,
        "other-owner",
        context,
        original.operationId
      )
    ).toThrow("saved request changed");
  });
});

it("keeps owner-scoped unresolved forks discoverable, including damaged drafts", () => {
  const storage = storageFixture();
  const branchId = crypto.randomUUID();
  expect(hasPendingCreation(storage, "owner", { branchId })).toBe(false);
  prepareCreation(storage, "owner", "edit", undefined, { branchId });
  expect(hasPendingCreation(storage, "owner", { branchId })).toBe(true);
  expect(hasPendingCreation(storage, "other", { branchId })).toBe(false);
  storage.setItem(`chatjs.eve.pending:owner:fork:${branchId}`, "damaged");
  expect(hasPendingCreation(storage, "owner", { branchId })).toBe(true);
});

it("keeps overlapping operations and follow-ups isolated by owner and operation", () => {
  const storage = storageFixture();
  const first = prepareCreation(storage, "owner", "first");
  saveCreationFollowUp(storage, "owner", "follow-up", first);
  const second = prepareCreation(storage, "owner", "second");
  expect(second.operationId).not.toBe(first.operationId);
  expect(readCreation(storage, "owner", first)).toEqual(first);
  expect(readCreation(storage, "other", first)).toBeUndefined();
  expect(readCreationFollowUp(storage, "owner", first)).toBe("follow-up");
  expect(readCreationFollowUp(storage, "owner", second)).toBe("");
  expect(storage.getItem("chatjs.eve.pending:owner")).toBeNull();
});

it("cannot restore a different operation stored at the addressed key", () => {
  const storage = storageFixture();
  const request = prepareCreation(storage, "owner", "Different operation");
  const operationId = crypto.randomUUID();
  storage.setItem(
    `chatjs.eve.pending:owner:operation:${operationId}`,
    JSON.stringify(request)
  );
  expect(readCreation(storage, "owner", { operationId })).toBeUndefined();
});
