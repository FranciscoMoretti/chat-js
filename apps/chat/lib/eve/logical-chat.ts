import type { BranchId, ChatId, NodeId } from "./conversation-intent";
import {
  initialSelection,
  navigate,
  selectTail,
} from "./conversation-navigation";
import {
  branchId as parseBranch,
  nodeId as parseNode,
  chatId as parseChat,
} from "./conversation-intent";
import { sharedPromptMessageId } from "@/chatjs/core/chat/contracts";
import type { ChatBranchGroup } from "@/chatjs/core/chat/contracts";
import { LogicalCommands } from "./logical-commands";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import type { EveMessage } from "eve/client";
import type { UseEveAgentReturn } from "eve/react";

import type { EveForkKind } from "../conversations/contracts";

interface EveBranchReference {
  forkKind?: EveForkKind | null;
  forkMessageId?: string | null;
  forkTurnId: string | null;
  id: string;
  parentBranchId: string | null;
}

type NativeChatAgent = UseEveAgentReturn;

type LogicalBranch = EveBranchReference & {
  readonly sessionId: string | null;
  readonly createdAt: Date | string;
  readonly initialModelId: string | null;
  readonly operationId: string;
};

interface LogicalNode {
  id: string;
  parentId: string | null;
  branchId: string;
  message: EveMessage;
}
interface LogicalChatSnapshot {
  readonly promptGroups: readonly ChatBranchGroup[];
  readonly readyBranches: ReadonlySet<string>;
  readonly chatId: ChatId;
  readonly branchId: BranchId;
  readonly cursorId: NodeId | null;
  readonly nodes: ReadonlyMap<string, LogicalNode>;
  readonly paths: ReadonlyMap<string, readonly string[]>;
  readonly aliases: ReadonlyMap<string, string>;
  readonly children: ReadonlyMap<string | null, readonly string[]>;
  readonly branches: readonly LogicalBranch[];
  readonly agents: ReadonlyMap<string, NativeChatAgent>;
  readonly error?: string;
}

const logicalNativeId = (sessionId: string, message: EveMessage): string =>
  JSON.stringify([sessionId, message.id]);

const aliasKey = (branchId: string, messageId: string): string =>
  JSON.stringify([branchId, messageId]);

const busy = (agent?: NativeChatAgent): boolean => {
  if (!agent) {
    return false;
  }
  return agent.status === "busy" || agent.status === "resuming";
};

const latestMessageTime = (
  agent: NativeChatAgent | undefined,
  createdAt: string | Date
): number => {
  let time = new Date(createdAt).getTime();
  if (!agent) {
    return time;
  }
  for (const event of agent.events ?? []) {
    if (
      (event.type === "delivery.consumed" || event.type === "model.started") &&
      event.meta?.at
    ) {
      time = Math.max(time, new Date(event.meta.at).getTime());
    }
  }
  return time;
};

/** A comparison continuation copies the parent history. Explicit boundaries truncate the copied prefix. */
const branchPrefix = (
  branch: LogicalBranch,
  paths: ReadonlyMap<string, readonly string[]>,
  aliases: ReadonlyMap<string, string>
): { prefix: readonly string[]; replaced?: string } => {
  if (
    branch.forkKind === "comparison" &&
    isNonEmptyString(branch.parentBranchId) &&
    !isNonEmptyString(branch.forkMessageId) &&
    !isNonEmptyString(branch.forkTurnId)
  ) {
    return { prefix: paths.get(branch.parentBranchId) ?? [] };
  }
  if (
    !isNonEmptyString(branch.parentBranchId) ||
    !isNonEmptyString(branch.forkMessageId)
  ) {
    return { prefix: [] };
  }
  const source = paths.get(branch.parentBranchId) ?? [];
  const boundary = aliases.get(
    aliasKey(branch.parentBranchId, branch.forkMessageId)
  );
  const index = boundary === undefined ? -1 : source.indexOf(boundary);
  if (index < 0) {
    throw new Error("The saved branch message is not available in its source.");
  }
  return { prefix: source.slice(0, index), replaced: boundary };
};

const inheritedHistoryId = (
  message: EveMessage,
  prefix: readonly string[],
  nodes: ReadonlyMap<string, LogicalNode>
): string | undefined => {
  const historyId = message.metadata?.imported
    ? message.metadata.historyId
    : undefined;
  const id = historyId === undefined ? undefined : prefix[Number(historyId)];
  if (id !== undefined && nodes.get(id)?.message.role !== message.role) {
    throw new Error(
      "Copied message roles do not match the saved branch prefix."
    );
  }
  return id;
};

const projectBranch = (
  branch: LogicalBranch,
  promptGroupId: string | undefined,
  agent: NativeChatAgent,
  nodes: Map<string, LogicalNode>,
  aliases: Map<string, string>,
  paths: ReadonlyMap<string, readonly string[]>
): { hasLocalMessage: boolean; path: string[] } => {
  const messages = agent.messages.filter(
    (message) =>
      !(message.metadata?.optimistic && message.metadata.status === "failed")
  );
  const inherited = branchPrefix(branch, paths, aliases);
  const path: string[] = [];
  let hasPrompt = false;
  for (const message of messages) {
    const firstUser =
      !hasPrompt && message.role === "user" && !message.metadata?.imported;
    if (firstUser) {
      hasPrompt = true;
    }
    const inheritedId = inheritedHistoryId(message, inherited.prefix, nodes);
    const replacementId =
      firstUser && branch.forkKind === "regenerate"
        ? inherited.replaced
        : undefined;
    const id =
      inheritedId ??
      replacementId ??
      (firstUser && isNonEmptyString(promptGroupId)
        ? sharedPromptMessageId(promptGroupId)
        : logicalNativeId(branch.sessionId ?? branch.id, message));
    if (!nodes.has(id)) {
      nodes.set(id, {
        branchId: branch.id,
        id,
        message,
        parentId: path.at(-1) ?? null,
      });
    }
    aliases.set(aliasKey(branch.id, message.id), id);
    if (!path.includes(id)) {
      path.push(id);
    }
  }
  const needsResponse =
    branch.forkKind === "regenerate" ||
    (Boolean(promptGroupId) && branch.forkKind !== "edit");
  if (needsResponse) {
    return {
      hasLocalMessage: messages
        .filter((message) => !message.metadata?.imported)
        .some((message) => message.role === "assistant"),
      path,
    };
  }
  return { hasLocalMessage: hasPrompt, path };
};

/**
 * Chat identity and selection are independent of native session lifetime.
 * Durable branch intent plus native replay reconstructs this disposable index.
 * Content remains in the native store; copied prefixes never become writers.
 */
class LogicalChat {
  public readonly commands = new LogicalCommands();
  private branches: LogicalBranch[] = [];
  private promptGroups: readonly ChatBranchGroup[] = [];
  private groupByOperation = new Map<string, ChatBranchGroup>();
  private readonly agents = new Map<string, NativeChatAgent>();
  private readonly listeners = new Set<() => void>();
  private selection: ReturnType<typeof initialSelection>;
  private visible = false;
  private onSelected: (() => void) | undefined;
  private snapshot: LogicalChatSnapshot;

  public readonly chatId: ChatId;
  public constructor(
    chatId: string,
    initialBranchId: string,
    hydrateLatest = false
  ) {
    this.chatId = parseChat.parse(chatId);
    this.selection = initialSelection(initialBranchId, hydrateLatest);
    this.snapshot = {
      promptGroups: this.promptGroups,
      agents: new Map(),
      aliases: new Map(),
      branches: [],
      chatId: this.chatId,
      children: new Map(),
      branchId: this.selection.branch,
      cursorId: null,
      nodes: new Map(),
      paths: new Map(),
      readyBranches: new Set(),
    };
  }

  public getSnapshot = (): LogicalChatSnapshot => this.snapshot;
  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  public setBranches(
    branches: readonly LogicalBranch[],
    promptGroups: readonly ChatBranchGroup[] = []
  ): void {
    this.promptGroups = promptGroups;
    this.groupByOperation = new Map(
      promptGroups.flatMap((group) =>
        group.operationIds.map((id) => [id, group] as const)
      )
    );
    const byOperation = new Map(
      branches.map((branch) => [branch.operationId, branch])
    );
    const emitted = new Set<string>();
    // Keep unrelated branches chronological and insert siblings in their prompt's declared order.
    this.branches = branches
      .toSorted(
        (left, right) =>
          new Date(left.createdAt).getTime() -
            new Date(right.createdAt).getTime() ||
          left.id.localeCompare(right.id)
      )
      .flatMap((branch) => {
        const group = this.groupByOperation.get(branch.operationId);
        if (!group) {
          return [branch];
        }
        if (emitted.has(group.id)) {
          return [];
        }
        emitted.add(group.id);
        return group.operationIds.flatMap((id) => byOperation.get(id) ?? []);
      });
    this.publish();
  }

  public observe(branchId: string, agent: NativeChatAgent): void {
    const previous = this.agents.get(branchId);
    if (
      previous?.messages === agent.messages &&
      previous.events === agent.events &&
      previous.status === agent.status &&
      previous.error === agent.error
    ) {
      return;
    }
    this.agents.set(branchId, agent);
    this.publish();
  }

  public setVisible(visible: boolean): void {
    if (this.visible && !visible) {
      this.leave();
    }
    this.visible = visible;
  }

  public navigationGuard(): () => boolean {
    const { revision } = this.selection;
    return () => this.selection.revision === revision;
  }
  public leave(): void {
    this.selection = navigate(this.selection, { kind: "leave" });
    this.onSelected = undefined;
  }
  public selectBranch(branchId: string, onSelected?: () => void): void {
    this.selection = navigate(this.selection, {
      kind: "select",
      branch: parseBranch.parse(branchId),
    });
    this.onSelected = onSelected;
    this.publish();
  }
  public selectNode(id: string): void {
    let node = this.snapshot.nodes.get(id);
    if (!node) {
      return;
    }
    let last = (this.snapshot.children.get(node.id) ?? []).at(-1);
    while (isNonEmptyString(last)) {
      node = this.snapshot.nodes.get(last) ?? node;
      last = (this.snapshot.children.get(node.id) ?? []).at(-1);
    }
    this.onSelected = undefined;
    this.selection = navigate(this.selection, {
      kind: "node",
      branch: parseBranch.parse(node.branchId),
      cursor: parseNode.parse(node.id),
      follow:
        node.message.role === "user" && busy(this.agents.get(node.branchId)),
    });
    this.publish();
  }

  public logicalId(branchId: string, nativeId: string): string | undefined {
    return this.snapshot.aliases.get(aliasKey(branchId, nativeId));
  }

  public siblings(
    branchId: string,
    nativeId: string
  ): { ids: readonly string[]; index: number } {
    const id = this.logicalId(branchId, nativeId);
    if (!isNonEmptyString(id)) {
      return { ids: [], index: -1 };
    }
    const node = this.snapshot.nodes.get(id);
    if (!node) {
      return { ids: [], index: -1 };
    }
    const ids = this.snapshot.children.get(node.parentId) ?? [];
    return { ids, index: ids.indexOf(id) };
  }

  private selectHydratedBranch(
    paths: ReadonlyMap<string, readonly string[]>
  ): void {
    if (
      this.selection.kind === "hydrate" &&
      paths.size === this.branches.length &&
      this.branches.every(
        (branch) => this.agents.get(branch.id)?.status !== "resuming"
      )
    ) {
      const newest = this.branches
        .toSorted(
          (left, right) =>
            latestMessageTime(this.agents.get(left.id), left.createdAt) -
            latestMessageTime(this.agents.get(right.id), right.createdAt)
        )
        .at(-1);
      if (newest) {
        this.selection = navigate(this.selection, {
          kind: "hydrate",
          branch: parseBranch.parse(newest.id),
        });
      }
    }
  }

  private selectReadyBranch(
    paths: ReadonlyMap<string, readonly string[]>,
    readyBranches: ReadonlySet<string>
  ): (() => void) | undefined {
    const pending = this.selection;
    if (pending.kind !== "selecting" || !readyBranches.has(pending.target)) {
      return undefined;
    }
    const tail = paths.get(pending.target)?.at(-1);
    if (tail === undefined) {
      return undefined;
    }
    this.selection = navigate(pending, {
      kind: "ready",
      branch: pending.target,
      cursor: parseNode.parse(tail),
      revision: pending.revision,
    });
    const callback = this.onSelected;
    this.onSelected = undefined;
    return callback;
  }

  private publish(): void {
    const nodes = new Map<string, LogicalNode>();
    const paths = new Map<string, string[]>();
    const readyBranches = new Set<string>();
    const aliases = new Map<string, string>();
    const children = new Map<string | null, string[]>();
    const waiting = new Map(this.branches.map((branch) => [branch.id, branch]));
    let error: string | undefined;
    // Parents must be reduced before descendants, regardless of stream arrival.
    while (waiting.size > 0) {
      let progressed = false;
      for (const [id, branch] of waiting) {
        if (
          isNonEmptyString(branch.parentBranchId) &&
          !paths.has(branch.parentBranchId)
        ) {
          continue;
        }
        const agent = this.agents.get(id);
        if (agent === undefined || agent.messages.length === 0) {
          continue;
        }
        try {
          const stagedNodes = new Map(nodes);
          const stagedAliases = new Map(aliases);
          const projection = projectBranch(
            branch,
            this.groupByOperation.get(branch.operationId)?.id,
            agent,
            stagedNodes,
            stagedAliases,
            paths
          );
          for (const [key, node] of stagedNodes) {
            nodes.set(key, node);
          }
          for (const [key, alias] of stagedAliases) {
            aliases.set(key, alias);
          }
          paths.set(id, projection.path);
          if (projection.hasLocalMessage) {
            readyBranches.add(id);
          }
        } catch (projectionError) {
          error =
            projectionError instanceof Error
              ? projectionError.message
              : "Unable to restore the chat tree.";
        }
        waiting.delete(id);
        progressed = true;
      }
      if (!progressed) {
        break;
      }
    }
    // Insertion order follows durable branch reservation order, never stream arrival.
    for (const node of nodes.values()) {
      const siblings = children.get(node.parentId) ?? [];
      siblings.push(node.id);
      children.set(node.parentId, siblings);
    }
    this.selectHydratedBranch(paths);
    const onSelected = this.selectReadyBranch(paths, readyBranches);
    this.selection = selectTail(this.selection, paths);
    this.snapshot = {
      promptGroups: this.promptGroups,
      agents: new Map(this.agents),
      aliases,
      branches: this.branches,
      chatId: this.chatId,
      children,
      branchId: this.selection.branch,
      cursorId: this.selection.cursor,
      error,
      nodes,
      paths,
      readyBranches,
    };
    onSelected?.();
    for (const listener of this.listeners) {
      listener();
    }
  }
}

const logicalChatBusy = (snapshot: LogicalChatSnapshot): boolean =>
  [...snapshot.agents.values()].some((agent) => busy(agent));

export { LogicalChat, logicalChatBusy, aliasKey };
export type { LogicalBranch, LogicalChatSnapshot, NativeChatAgent };
