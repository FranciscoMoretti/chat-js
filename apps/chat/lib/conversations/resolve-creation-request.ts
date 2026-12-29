import { creationHandler } from "@/chatjs/generated/installed-creation";
import { finishCurrentCreation } from "./creation-storage";
import type { SelectedCreation, StorageAccess } from "./creation-contract";
import type { CreationScope } from "./creation-storage";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

/** All sends and retries pass the exact saved request to the installed handler. */
export const resolveCreationRequest = async (
  storage: StorageAccess,
  ownerId: string,
  operation: ReadonlyNativeSurface<SelectedCreation>,
  scope?: ReadonlyNativeSurface<CreationScope>
) => {
  const binding = await creationHandler.resolve(storage, ownerId, operation);
  finishCurrentCreation(
    storage,
    ownerId,
    operation.operationId,
    scope ?? { operationId: operation.operationId }
  );
  return binding;
};
