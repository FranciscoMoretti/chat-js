import { createConversationInput } from "./contracts";
import { requestConversation } from "./create-conversation";
import type {
  CreationContribution,
  CreationHandler,
} from "./creation-contract";

const single: CreationHandler = {
  parse(input) {
    const result = createConversationInput.safeParse(input);
    if (!result.success) {
      throw new Error(
        "This installation cannot read the saved request. Restore the original plugins and retry in this tab.",
        { cause: result.error }
      );
    }
    return result.data;
  },
  prepare(input, modelIds, saved) {
    if (modelIds.length > 1) {
      throw new Error("Choose one model for this installation.");
    }
    if (saved) {
      return createConversationInput.parse(saved);
    }
    const parsed = createConversationInput.safeParse({
      ...input,
      modelId: modelIds[0],
    });
    if (!parsed.success) {
      throw new Error("Enter a message between 1 and 16,000 characters.");
    }
    return parsed.data;
  },
  async resolve(_storage, _ownerId, operation) {
    return await requestConversation(createConversationInput.parse(operation));
  },
};

export const createCreationHandler = (
  contribution?: CreationContribution
): CreationHandler => {
  if (!contribution) {
    return single;
  }
  return {
    parse(input) {
      const result = contribution.parse(input);
      return result.status === "declined" ? single.parse(input) : result.value;
    },
    prepare(...args) {
      const result = contribution.prepare(...args);
      return result.status === "declined"
        ? single.prepare(...args)
        : result.value;
    },
    async resolve(...args) {
      const result = await contribution.resolve(...args);
      return result.status === "declined"
        ? await single.resolve(...args)
        : result.value;
    },
  };
};
