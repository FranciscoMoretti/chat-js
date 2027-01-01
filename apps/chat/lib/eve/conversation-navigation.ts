import { branchId, nodeId, unreachable } from "./conversation-intent";
import type { BranchId, NodeId } from "./conversation-intent";

type Selection = Readonly<{
  branch: BranchId;
  cursor: NodeId | null;
  revision: number;
}> &
  (
    | Readonly<{ kind: "hydrate" | "follow" | "fixed" }>
    | Readonly<{ kind: "selecting"; target: BranchId }>
  );
type NavigationEvent =
  | Readonly<{ kind: "leave" }>
  | Readonly<{ kind: "select"; branch: BranchId }>
  | Readonly<{
      kind: "node";
      branch: BranchId;
      cursor: NodeId;
      follow: boolean;
    }>
  | Readonly<{ kind: "hydrate"; branch: BranchId }>
  | Readonly<{ kind: "tail"; branch: BranchId; cursor: NodeId }>
  | Readonly<{
      kind: "ready";
      branch: BranchId;
      cursor: NodeId;
      revision: number;
    }>;
export const initialSelection = (id: string, hydrate: boolean): Selection => ({
  kind: hydrate ? "hydrate" : "follow",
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
    case "hydrate": {
      return state.kind === "hydrate"
        ? { branch: event.branch, cursor: null, kind: "follow", revision }
        : state;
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
