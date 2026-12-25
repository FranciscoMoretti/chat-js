import type { FollowupContext } from "./followup-context";

/** A successful claim binds both operations to the same completed turn. */
export const suggestForTurn = async (
  context: FollowupContext,
  options: {
    enabled: boolean;
    claim: () => Promise<{
      generate: (exchange: FollowupContext) => Promise<readonly string[]>;
      save: (suggestions: readonly string[]) => Promise<void>;
    } | null>;
  }
): Promise<void> => {
  if (!options.enabled || !context.assistant.trim()) {
    return;
  }
  const turn = await options.claim();
  if (turn) {
    const suggestions = await turn.generate(context);
    await turn.save(suggestions);
  }
};
