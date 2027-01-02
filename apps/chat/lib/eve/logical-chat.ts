import { activeTurn } from "eve/events";
import type {
  BranchId,
  ChatId,
  NodeId,
  EditPreview,
} from "./conversation-intent";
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

import type { EveMessage, SessionSnapshot } from "eve/client";
import type { UseEveAgentReturn } from "eve/react";

import type { EveForkKind } from "../conversations/contracts";

interface EveBranchReference {
  readonly forkPrefixLength?: number | null;
  forkKind?: EveForkKind | null;
  forkMessageId?: string | null;
  forkTurnId: string | null;
  id: string;
  parentBranchId: string | null;
}

type NativeChatAgent = UseEveAgentReturn;

type History = Pick<NativeChatAgent, "events" | "messages" | "session">;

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
  readonly pendingEdit?: EditPreview;
  readonly destination?: BranchId;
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

const startsAtRoot = (branch: Readonly<EveBranchReference>): boolean =>
  branch.forkKind === "edit" && branch.forkPrefixLength === 0;
// Database timestamps may tie. Resolve ancestry once per family update,
// independently of the order in which native sessions attach.
const parentsFirst = (branches: readonly LogicalBranch[]): LogicalBranch[] => {
  const remaining = new Map(branches.map((branch) => [branch.id, branch]));
  const ordered: LogicalBranch[] = [];
  for (const branch of branches) {
    const chain: LogicalBranch[] = [];
    let entry = remaining.get(branch.id);
    while (entry) {
      remaining.delete(entry.id);
      chain.push(entry);
      entry = isNonEmptyString(entry.parentBranchId)
        ? remaining.get(entry.parentBranchId)
        : undefined;
    }
    ordered.push(...chain.toReversed());
  }
  return ordered;
};

const needsParent = (
  branch: LogicalBranch,
  paths: ReadonlyMap<string, readonly string[]>
): boolean =>
  !startsAtRoot(branch) &&
  isNonEmptyString(branch.parentBranchId) &&
  !paths.has(branch.parentBranchId);
type Version =
  | Readonly<{ kind: "node"; id: string }>
  | Readonly<{ kind: "branch"; id: BranchId }>;

// A second edit of the same copied prefix shares its first edit's anchor.
// Never guess from the text of a prompt or parse EVE's opaque message IDs.
const forkParent = (
  branch: LogicalBranch,
  snapshot: LogicalChatSnapshot,
  branches: ReadonlyMap<string, LogicalBranch>
): string | null | undefined => {
  let current = branch;
  const seen = new Set<string>();
  while (!seen.has(current.id)) {
    seen.add(current.id);
    if (startsAtRoot(current) || !isNonEmptyString(current.parentBranchId)) {
      return null;
    }
    if (!isNonEmptyString(current.forkMessageId)) {
      return undefined;
    }
    const boundary = snapshot.aliases.get(
      aliasKey(current.parentBranchId, current.forkMessageId)
    );
    if (boundary !== undefined) {
      if (current.forkKind === "regenerate") {
        return boundary;
      }
      return current.forkKind === "edit"
        ? snapshot.nodes.get(boundary)?.parentId
        : undefined;
    }
    const parent = branches.get(current.parentBranchId);
    if (
      !parent ||
      current.forkKind !== parent.forkKind ||
      typeof current.forkPrefixLength !== "number" ||
      current.forkPrefixLength !== parent.forkPrefixLength
    ) {
      return undefined;
    }
    current = parent;
  }
  return undefined;
};

const branchPrefix = (
  branch: LogicalBranch,
  paths: ReadonlyMap<string, readonly string[]>,
  aliases: ReadonlyMap<string, string>
): { prefix: readonly string[]; replaced?: string } => {
  if (startsAtRoot(branch)) {
    return { prefix: [] };
  }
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
  agent: History,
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
  private readonly histories = new Map<string, History>();
  private readonly agents = new Map<string, NativeChatAgent>();
  private readonly listeners = new Set<() => void>();
  private selection: ReturnType<typeof initialSelection>;
  private visible = false;
  private onSelected: (() => void) | undefined;
  private snapshot: LogicalChatSnapshot;
  private versionIndex = new Map<string | null, Version[]>();

  public readonly chatId: ChatId;
  public constructor(chatId: string, initialBranchId: string) {
    this.chatId = parseChat.parse(chatId);
    this.selection = initialSelection(initialBranchId);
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
    const nextSessions = new Map(branches.map((b) => [b.id, b.sessionId]));
    for (const previous of this.branches) {
      if (nextSessions.get(previous.id) !== previous.sessionId) {
        this.histories.delete(previous.id);
        this.agents.delete(previous.id);
      }
    }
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
    this.branches = parentsFirst(
      branches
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
        })
    );
    this.publish();
  }

  public hydrate(id: string, snapshot: SessionSnapshot): void {
    if (
      id !== this.selection.branch ||
      this.histories.has(id) ||
      this.agents.has(id)
    ) {
      return;
    }
    if (
      !this.branches.some(
        (b) => b.id === id && b.sessionId === snapshot.session.sessionId
      )
    ) {
      return;
    }
    // Never reduce server events here. Only EVE materializes the initial messages.
    this.histories.set(id, {
      session: snapshot.session,
      events: snapshot.events,
      messages: [],
    });
  }
  public seed(id: string, sessionId: string) {
    const history = this.histories.get(id);
    // EVE's source cursor counts stream lines, not events. Restore the pair atomically.
    if (history?.session?.sessionId === sessionId) {
      return { initialSession: history.session, initialEvents: history.events };
    }
    return { initialSession: { sessionId, streamIndex: 0 } };
  }

  public detach(id: string, sessionId: string): void {
    if (
      this.branches.some((b) => b.id === id && b.sessionId === sessionId) &&
      this.agents.delete(id)
    ) {
      this.publish();
    }
  }

  public observers(active: boolean): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const [id, agent] of this.agents) {
      if (busy(agent) || activeTurn(agent.view)) {
        ids.add(id);
      }
    }
    if (!active) {
      return ids;
    }
    const byId = new Map(this.branches.map((b) => [b.id, b]));
    const lineage = new Set<string>();
    const addPath = (id: string): void => {
      let current = byId.get(id);
      while (current && !lineage.has(current.id)) {
        lineage.add(current.id);
        if (startsAtRoot(current)) {
          break;
        }
        current = isNonEmptyString(current.parentBranchId)
          ? byId.get(current.parentBranchId)
          : undefined;
      }
    };
    addPath(this.selection.branch);
    if (this.selection.kind === "selecting") {
      addPath(this.selection.target);
    }
    const comparisons = new Set<string>();
    for (const id of lineage) {
      ids.add(id);
      const branch = byId.get(id);
      const group = branch && this.groupByOperation.get(branch.operationId);
      for (const op of group?.operationIds ?? []) {
        comparisons.add(op);
      }
    }
    for (const branch of this.branches) {
      // Modern forks have explicit anchors. Only legacy and comparison branches
      // need replay to discover which version they represent.
      if (
        comparisons.has(branch.operationId) ||
        this.needsDiscovery(branch, lineage)
      ) {
        ids.add(branch.id);
      }
    }
    return ids;
  }

  private needsDiscovery(
    branch: LogicalBranch,
    lineage: ReadonlySet<string>
  ): boolean {
    if (this.histories.has(branch.id)) {
      return false;
    }
    const parent = branch.parentBranchId;
    if (!isNonEmptyString(parent)) {
      return this.groupByOperation.has(branch.operationId);
    }
    if (!lineage.has(parent)) {
      return false;
    }
    if (
      branch.forkKind === "regenerate" &&
      this.groupByOperation.has(
        this.branches.find((b) => b.id === parent)?.operationId ?? ""
      )
    ) {
      return true;
    }
    return (
      !isNonEmptyString(branch.forkMessageId) ||
      this.groupByOperation.has(branch.operationId)
    );
  }

  public observe(branchId: string, agent: NativeChatAgent): void {
    if (
      agent.session &&
      !this.branches.some(
        (b) => b.id === branchId && b.sessionId === agent.session?.sessionId
      )
    ) {
      return;
    }
    const previous = this.agents.get(branchId);
    if (
      previous?.messages === agent.messages &&
      previous.events === agent.events &&
      previous.session?.streamIndex === agent.session?.streamIndex &&
      previous.status === agent.status &&
      previous.error === agent.error
    ) {
      return;
    }
    this.agents.set(branchId, agent);
    if (agent.status !== "resuming") {
      this.histories.set(branchId, {
        events: agent.events,
        session: agent.session,
        messages: agent.messages,
      });
    }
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
  public selectBranch(
    branchId: string,
    onSelected?: () => void,
    edit?: EditPreview
  ): void {
    this.selection = navigate(this.selection, {
      kind: "select",
      edit,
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

  private indexVersions(): void {
    const { nodes, paths } = this.snapshot;
    const perBranch = new Map<string, LogicalNode[]>();
    for (const node of nodes.values()) {
      const list = perBranch.get(node.branchId) ?? [];
      list.push(node);
      perBranch.set(node.branchId, list);
    }
    const byId = new Map(this.branches.map((branch) => [branch.id, branch]));
    const index = new Map<string | null, Version[]>();
    const add = (parent: string | null, item: Version): void => {
      const versions = index.get(parent) ?? [];
      versions.push(item);
      index.set(parent, versions);
    };
    // Interleave replayed nodes and unopened destinations in durable reservation order.
    for (const branch of this.branches) {
      for (const node of perBranch.get(branch.id) ?? []) {
        add(node.parentId, { kind: "node", id: node.id });
      }
      if (
        paths.has(branch.id) ||
        !isNonEmptyString(branch.sessionId) ||
        this.groupByOperation.has(branch.operationId)
      ) {
        continue;
      }
      const parent = forkParent(branch, this.snapshot, byId);
      if (parent !== undefined) {
        add(parent, { kind: "branch", id: parseBranch.parse(branch.id) });
      }
    }
    this.versionIndex = index;
  }

  public versions(
    branchId: string,
    nativeId: string
  ): { items: readonly Version[]; index: number } {
    const id = this.logicalId(branchId, nativeId);
    const node = id === undefined ? undefined : this.snapshot.nodes.get(id);
    if (!node) {
      return { items: [], index: -1 };
    }
    const items = this.versionIndex.get(node.parentId) ?? [];
    return {
      items,
      index: items.findIndex((item) => item.kind === "node" && item.id === id),
    };
  }

  public selectVersion(version: Version): void {
    if (version.kind === "node") {
      this.selectNode(version.id);
      return;
    }
    if (!this.branches.some((branch) => branch.id === version.id)) {
      return;
    }
    this.onSelected = undefined;
    this.selection = navigate(this.selection, {
      kind: "open",
      branch: version.id,
    });
    this.publish();
  }

  private selectReadyBranch(
    paths: ReadonlyMap<string, readonly string[]>,
    readyBranches: ReadonlySet<string>
  ): (() => void) | undefined {
    const pending = this.selection;
    if (pending.kind !== "selecting") {
      return undefined;
    }
    const agent = this.agents.get(pending.target);
    // An accepted edit owns recovery on its destination. A failed read
    // must expose Reconnect instead of leaving the source preview spinning.
    const unavailable =
      pending.edit !== undefined &&
      agent?.status === "idle" &&
      agent.error !== undefined;
    const tail = paths.get(pending.target)?.at(-1);
    if (
      !unavailable &&
      (!readyBranches.has(pending.target) || tail === undefined)
    ) {
      return undefined;
    }
    this.selection = navigate(pending, {
      kind: "ready",
      branch: pending.target,
      cursor: tail === undefined ? null : parseNode.parse(tail),
      revision: pending.revision,
    });
    const callback = this.onSelected;
    this.onSelected = undefined;
    return callback;
  }

  private pendingNavigation() {
    const current = this.selection;
    return current.kind === "selecting"
      ? { destination: current.target, pendingEdit: current.edit }
      : {};
  }
  private publish(): void {
    const nodes = new Map<string, LogicalNode>();
    const paths = new Map<string, string[]>();
    const readyBranches = new Set<string>();
    const aliases = new Map<string, string>();
    const children = new Map<string | null, string[]>();
    let error: string | undefined;
    for (const branch of this.branches) {
      const { id } = branch;
      if (needsParent(branch, paths)) {
        continue;
      }
      const agent = this.agents.get(id) ?? this.histories.get(id);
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
        if (id !== this.selection.branch) {
          continue;
        }
        error =
          projectionError instanceof Error
            ? projectionError.message
            : "Unable to restore the chat tree.";
      }
    }
    // Insertion order follows durable branch reservation order, never stream arrival.
    for (const node of nodes.values()) {
      const siblings = children.get(node.parentId) ?? [];
      siblings.push(node.id);
      children.set(node.parentId, siblings);
    }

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
      ...this.pendingNavigation(),
      error,
      nodes,
      paths,
      readyBranches,
    };
    this.indexVersions();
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
