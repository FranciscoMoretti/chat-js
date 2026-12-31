import type { DeletionCommand } from "./lifecycle/protocol";
import type { SupportedLifecycleProvider } from "./lifecycle/provider";
import { workerDeletionLifecycle } from "./lifecycle/worker";
import { deletionPath, deletionReceipt } from "./lifecycle/protocol";
import { connectAgent } from "./worker-host";
import { eveRequest } from "./server";

const DELETION_TIMEOUT_MS = 150_000;
type DeletionLifecycle = Pick<
  SupportedLifecycleProvider,
  "check" | "prepare" | "retire" | "purge"
>;

const requestStage = async (
  ownerId: string,
  command: Readonly<DeletionCommand>
) => {
  const response = await eveRequest(ownerId, deletionPath, {
    method: "POST",
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(DELETION_TIMEOUT_MS),
  });
  if (response.status !== 200) {
    throw new Error("Worker cleanup incomplete.");
  }
  const receipt = deletionReceipt.parse(await response.json());
  if (
    receipt.command.stage !== command.stage ||
    (command.stage !== "check" &&
      (receipt.command.stage === "check" ||
        receipt.command.sessionId !== command.sessionId))
  ) {
    throw new Error("Worker cleanup receipt does not match the request.");
  }
  return receipt.resources;
};

// The connected worker calls back for settlement under its durable retirement
// lock. Chat never assumes a timeout or a submitted end command proves erasure.
export const requireEveDeletionLifecycle = (
  ownerId: string
): DeletionLifecycle => {
  if (!connectAgent) {
    return workerDeletionLifecycle();
  }
  const resourcesFor = async (
    stage: "prepare" | "purge",
    sessionId: string
  ) => {
    const resources = await requestStage(ownerId, { stage, sessionId });
    if (resources?.runIds.includes(sessionId) !== true) {
      throw new Error("Missing worker resource inventory.");
    }
    return resources;
  };
  return {
    async check() {
      await requestStage(ownerId, { stage: "check" });
    },
    async retire(sessionIds) {
      for (const sessionId of new Set(sessionIds)) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Settle overlapping descendant usage one root at a time.
        await requestStage(ownerId, { stage: "retire", sessionId });
      }
    },
    prepare: async (sessionId) => await resourcesFor("prepare", sessionId),
    purge: async (sessionId) => await resourcesFor("purge", sessionId),
  };
};
