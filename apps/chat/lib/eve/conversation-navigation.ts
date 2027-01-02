import { branchId, nodeId, unreachable } from "./conversation-intent";
import type { BranchId, NodeId, EditPreview } from "./conversation-intent";

type Selection = Readonly<{
  branch: BranchId;
  cursor: NodeId | null;
  revision: number;
}> &
  (
    | Readonly<{ kind: "follow" | "fixed" }>
    | Readonly<{ kind: "selecting"; target: BranchId; edit?: EditPreview }>
  );
type NavigationEvent =
  | Readonly<{ kind: "leave" }>
  | Readonly<{ kind: "open"; branch: BranchId }>
  | Readonly<{ kind: "select"; branch: BranchId; edit?: EditPreview }>
  | Readonly<{
      kind: "node";
      branch: BranchId;
      cursor: NodeId;
      follow: boolean;
    }>
  | Readonly<{ kind: "tail"; branch: BranchId; cursor: NodeId }>
  | Readonly<{
      kind: "ready";
      branch: BranchId;
      cursor: NodeId | null;
      revision: number;
    }>;
export const initialSelection = (id: string): Selection => ({
  kind: "follow",
  branch: branchId.parse(id),
  cursor: null,
  revision: 0,
});
export const navigate = (
  state: Selection,
  event: NavigationEvent
): Selection => {
  const { branch, cursor, revision } = state;
  switch (event.kind) {
    case "open": {
      return {
        kind: "follow",
        branch: event.branch,
        cursor: null,
        revision: revision + 1,
      };
    }
    case "leave": {
      return { branch, cursor, revision: revision + 1, kind: "fixed" };
    }
    case "select": {
      return {
        branch,
        cursor,
        revision: revision + 1,
        kind: "selecting",
        target: event.branch,
        edit: event.edit,
      };
    }
    case "node": {
      return {
        branch: event.branch,
        cursor: event.cursor,
        revision: revision + 1,
        kind: event.follow ? "follow" : "fixed",
      };
    }
    case "tail": {
      return branch === event.branch &&
        (state.kind !== "fixed" || cursor === null)
        ? { ...state, cursor: event.cursor }
        : state;
    }
    case "ready": {
      return state.kind === "selecting" &&
        state.target === event.branch &&
        revision === event.revision
        ? {
            branch: event.branch,
            cursor: event.cursor,
            kind: "follow",
            revision,
          }
        : state;
    }
    default: {
      return unreachable(event);
    }
  }
};
export const selectTail = (
  state: Selection,
  paths: ReadonlyMap<string, readonly string[]>
): Selection => {
  const tail = paths.get(state.branch)?.at(-1);
  return tail === undefined
    ? state
    : navigate(state, {
        kind: "tail",
        branch: state.branch,
        cursor: nodeId.parse(tail),
      });
};

// Only a branch in the authenticated family can be selected by a URL.
export const openingBranch = (
  branches: readonly Readonly<{ id: string; createdAt: string | Date }>[],
  requested: string,
  explicit: string | null,
  pending?: string
): BranchId => {
  const exact = branches.find((b) => b.id === explicit);
  const [latest] = branches.toSorted(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return branchId.parse(exact?.id ?? pending ?? latest?.id ?? requested);
};
