import type { z } from "zod";
import type {
  multiModelCreationInput,
  createConversationInput,
  conversationBinding,
} from "./contracts";
import type { ReadonlyEveMessageInput } from "../eve/readonly-message-types";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

export type SingleCreation = z.output<typeof createConversationInput>;
export type SelectedCreation =
  | SingleCreation
  | (Omit<z.output<typeof multiModelCreationInput>, "forkKind"> & {
      forkKind?: "edit" | "comparison";
    });
export type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface CreationHandler {
  parse: (input: unknown) => SelectedCreation;
  prepare: (
    input: ReadonlyNativeSurface<
      Omit<SingleCreation, "message" | "modelId">
    > & { readonly message: ReadonlyEveMessageInput },
    modelIds: readonly string[],
    saved?: SelectedCreation
  ) => SelectedCreation;
  resolve: (
    storage: StorageAccess,
    ownerId: string,
    operation: ReadonlyNativeSurface<SelectedCreation>
  ) => Promise<z.output<typeof conversationBinding>>;
}

/** Only an explicit decline permits the host to start its own operation. */
export type Contribution<T> =
  | { status: "declined" }
  | { status: "handled"; value: T };
export interface CreationContribution {
  parse: (
    ...args: Parameters<CreationHandler["parse"]>
  ) => Contribution<SelectedCreation>;
  prepare: (
    ...args: Parameters<CreationHandler["prepare"]>
  ) => Contribution<SelectedCreation>;
  resolve: (
    ...args: Parameters<CreationHandler["resolve"]>
  ) => Promise<Contribution<Awaited<ReturnType<CreationHandler["resolve"]>>>>;
}

export interface TurnDestinations {
  sendToSession: (modelId: string) => Promise<void>;
  forkFromHere: (modelIds: readonly string[]) => Promise<void>;
}

export type TurnContribution = (
  modelIds: readonly string[],
  destinations: Pick<TurnDestinations, "forkFromHere">
) => Promise<{ status: "handled" | "declined" }>;

/** Definitive rejection permits draft recovery without replaying the failed operation. */
export class CreationRejectedError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  constructor(message: string, code?: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = "CreationRejectedError";
  }
}
