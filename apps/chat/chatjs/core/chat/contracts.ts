import { v5 as uuidv5 } from "uuid";
import { chatId } from "@/lib/eve/conversation-intent";
import type { UseEveAgentReturn } from "eve/react";
import type { EveForkKind } from "@/lib/conversations/contracts";
import type { ReadonlyEveMessageInput } from "@/lib/eve/readonly-message-types";
import type { SessionStreamEvent } from "eve/client";
import type { SQL } from "drizzle-orm";
import type { Database } from "@/lib/db/client";

/** Both sides can address a new root before its first delivery is acknowledged.
 * The authenticated owner supplies the namespace. Forks inherit the source chat.
 */
export const rootChatId = (ownerId: string, operation: string) =>
  chatId.parse(
    uuidv5(
      JSON.stringify(["chatjs:root", ownerId, operation.toLowerCase()]),
      uuidv5.URL
    )
  );

/** Browser-safe context for recovering a request in its original draft location. */
export interface ChatCreationScope {
  readonly key: string;
  readonly label: string;
}

export interface ChatLinks {
  readonly href: string;
  readonly parentHref: string;
}

export interface ChatCreatedContext {
  /** Bound to this creation. A manual rename or another accepted suggestion wins. */
  readonly title: {
    readonly resolveModel: (
      modelId: string
    ) => Promise<import("@ai-sdk/provider").LanguageModelV4>;
    readonly isPending: () => Promise<boolean>;
    readonly suggest: (value: string) => Promise<boolean>;
  };
  readonly ownerId: string;
  readonly branchId: string;
  readonly message: ReadonlyEveMessageInput;
}

/** Presentation metadata for branches that share an authored message. */
export interface ChatBranchGroup {
  readonly id: string;
  /** Branch creation operations in prompt display order. */
  readonly operationIds: readonly string[];
  /** Serializable details interpreted by the integration that supplied the group. */
  readonly details?: unknown;
}

/** A conflict does not establish rejection. Keep the same operation for reconciliation. */
export class CreationConflictError extends Error {
  public readonly code: "creation_conflict" | "creation_in_progress";
  public constructor(
    message?: string,
    options?: Readonly<
      ErrorOptions & {
        code?: "creation_conflict" | "creation_in_progress";
      }
    >
  ) {
    super(message, options);
    this.code = options?.code ?? "creation_conflict";
    this.name = "CreationConflictError";
  }
}

/** Project selection must cover creation, visibility and membership cleanup together. */
export type ProjectSelection = Required<
  Pick<ChatServerIntegration, "onCreate" | "historyFilter" | "onDelete">
> &
  Pick<ChatServerIntegration, "links">;

/** Sync labels installed callbacks. Application callbacks can be supplied directly. */
export type ChatRegistration = ChatServerIntegration & {
  readonly pluginId?: string;
};

export interface ChatServerIntegration {
  /** Only the matching installed lifecycle receives its EVE hook payload. */
  readonly onAccountActivity?: (
    scope: {
      readonly ownerId: string;
      readonly branchId: string;
      readonly sessionId: string;
      readonly pluginId: string;
      readonly isChild: boolean;
    },
    payload: unknown,
    signal?: AbortSignal
  ) => Promise<unknown>;
  /** Candidate key only. Chat verifies the branch reference before projection. */
  publishedToolFile?: (input: {
    readonly branchId: string;
    readonly sessionId: string;
    readonly name: string;
    readonly callId: string;
    readonly output: unknown;
  }) => string | undefined;
  /** Runs under the owner lock, before reservation/replay. Throw CreationConflictError for a retired operation. */
  readonly resolveCreationChatId?: (
    tx: Readonly<Pick<Database, "select">>,
    ownerId: string,
    operationId: string
  ) => Promise<string | undefined>;
  /** May repeat at finalization; changes must commit with the caller's deletion fence. */
  readonly onFenceConversations?: (
    tx: Readonly<Pick<Database, "update">>,
    ownerId: string,
    members: readonly { readonly id: string; readonly operationId: string }[]
  ) => Promise<void>;
  /** Prompt groups for an already-authorized list of branch operations. */
  readonly branchGroups?: (
    ownerId: string,
    operationIds: readonly string[]
  ) => Promise<readonly ChatBranchGroup[]>;
  /** Grants read access beyond ownership. Core always requires bound conversations. */
  readonly publicReadFilter?: () => SQL;
  /** After a root creation response, outside its transaction. May repeat on recovery. */
  readonly afterCreate?: (context: ChatCreatedContext) => Promise<void>;
  /** After a branch is bound, outside its transaction. May repeat on recovery. */
  readonly afterBranch?: (context: {
    readonly ownerId: string;
    readonly branchId: string;
    readonly sessionId: string;
  }) => Promise<void>;
  /** Called only for a newly inserted logical chat, before its transaction commits. */
  readonly onCreate?: (context: {
    readonly tx: Readonly<Pick<Database, "select" | "insert">>;
    readonly chatId: string;
    readonly ownerId: string;
    readonly projectId?: string;
  }) => Promise<void>;
  /** Additional restriction ANDed with core ownership and cursor predicates. */
  readonly historyFilter?: (
    input: { readonly projectId?: string | null },
    surface: "sidebar" | "all",
    chat: { readonly chatId: SQL<string>; readonly ownerId: SQL<string> }
  ) => SQL | undefined;
  /** Batched links for already-authorized chat IDs. */
  readonly links?: (
    ownerId: string,
    chatIds: readonly string[]
  ) => Promise<ReadonlyMap<string, ChatLinks>>;
  /** Runs inside deletion's transaction before these conversations are tombstoned. */
  readonly onDeleteConversations?: (
    tx: Readonly<Pick<Database, "delete">>,
    context: {
      readonly branchIds: readonly string[];
      readonly sessionIds: readonly string[];
    }
  ) => Promise<void>;
  /** Called within deletion's existing transaction when the last session is removed. */
  readonly onDelete?: (
    tx: Readonly<Pick<Database, "delete">>,
    chatId: string
  ) => Promise<void>;
}

export interface ChatActionProps {
  readonly chat: {
    readonly id: string;
    readonly title: string;
    readonly branchId?: string | null;
    readonly state?: string;
  };
}
export interface ChatMessageProps {
  readonly branchId: string;
  readonly messageId: string;
  readonly disabled: boolean;
}
/** Group identity shared by reconstruction, response selection and edit recovery. */
export const sharedPromptMessageId = (groupId: string): string =>
  `group:${groupId}:user`;

/** Read only the lineage and display status needed to select an answer. */
export interface ResponseSnapshot {
  readonly promptGroups: readonly ChatBranchGroup[];
  readonly branchId: string;
  readonly branches: readonly {
    readonly id: string;
    readonly operationId: string;
    readonly initialModelId: string | null;
    readonly parentBranchId: string | null;
    readonly forkKind?: EveForkKind | null;
  }[];
  readonly paths: ReadonlyMap<string, readonly string[]>;
  readonly nodes: ReadonlyMap<
    string,
    {
      readonly parentId: string | null;
      readonly branchId: string;
      readonly message: { readonly role: string };
    }
  >;
}
export interface ChatResponseProps extends ChatMessageProps {
  readonly ownerId: string;
  readonly logicalMessageId: string | undefined;
  readonly snapshot: ResponseSnapshot & {
    readonly agents: ReadonlyMap<
      string,
      { readonly status: UseEveAgentReturn["status"] }
    >;
  };
  readonly controller: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly getSnapshot: () => ResponseSnapshot;
    readonly selectNode: (id: string) => void;
    readonly selectBranch: (id: string, onSelected: () => void) => void;
  };
  readonly onModelChange: (modelId: string) => void | Promise<void>;
}
export interface ChatSuggestionsProps {
  readonly sessionId: string;
  readonly branchId: string;
  readonly events: readonly SessionStreamEvent[];
  readonly lastMessage?: {
    readonly role: string;
    readonly metadata?: { readonly turnId?: string };
  };
  readonly disabled: boolean;
  readonly onSelect: (suggestion: string) => void;
}
