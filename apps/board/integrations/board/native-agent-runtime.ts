// Node loads this entry before EVE starts. Keep it free of runtime dependencies.
// Board authenticates the author and binds returned actors to active profiles,
// thread sessions and permissions. A plugin never supplies grants or credentials.
export interface BoardAgentRuntime {
  readonly wakePath: `/eve/v1/${string}`;
  readonly resolve: (
    event:
      | { kind: "task" | "direct"; recipient: string }
      | {
          kind: "message";
          reply: boolean;
          mentions: readonly string[];
          mentionsDefault: boolean;
          assignee: string | null;
          canContinue: boolean;
        }
  ) => readonly string[];
  readonly configure: (profile: {
    name: string;
    instructions: string;
    model: string | null;
  }) => { instructions: string; model: string | null };
}
