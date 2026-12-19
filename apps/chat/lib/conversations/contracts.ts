import { projectSelectionAvailable } from "./project-creation";
import { eveMessageInput } from "../eve/message-input";
import { frontendToolsSchema } from "@/lib/ai/types";
import { z } from "zod";

const MIN_IDENTIFIER_LENGTH = 1;
const MAX_MODEL_IDENTIFIER_LENGTH = 200;

const eveForkInput = z.strictObject({
  branchId: z.uuid(),
  beforeMessageId: z.string().min(1).max(512).optional(),
});

type EveForkInput = z.infer<typeof eveForkInput>;

const eveForkKind = z.enum(["edit", "regenerate", "comparison"]);

type EveForkKind = z.infer<typeof eveForkKind>;

const modelIdentifier = z
  .string()
  .min(MIN_IDENTIFIER_LENGTH)
  .max(MAX_MODEL_IDENTIFIER_LENGTH);

// Field order is part of the persisted admission hash. Keep model selection
// between the operation identity and the message for both request shapes.
const conversationFields = {
  message: eveMessageInput,
  selectedTool: frontendToolsSchema.optional(),
  fork: eveForkInput.optional(),
  forkKind: eveForkKind.optional(),
  projectId: z.uuid().optional(),
};

const validateConversation = (
  input: Readonly<{
    projectId?: string;
    fork?: Readonly<EveForkInput>;
    forkKind?: EveForkKind;
  }>,
  context: z.RefinementCtx
): void => {
  if (!projectSelectionAvailable(input.projectId)) {
    context.addIssue({
      code: "custom",
      message: "Project selection is unavailable.",
    });
  }
  if (input.fork && input.projectId !== undefined) {
    context.addIssue({
      code: "custom",
      message: "Forks inherit their source project.",
    });
  }
  if (input.forkKind && !input.fork) {
    context.addIssue({
      code: "custom",
      message: "Fork intent requires a source conversation.",
    });
  }
};

const createConversationInput = z
  .strictObject({
    operationId: z.uuid(),
    modelId: modelIdentifier.optional(),
    ...conversationFields,
  })
  .superRefine(validateConversation);

export const multiModelCreationInput = z
  .strictObject({
    operationId: z.uuid(),
    modelIds: z.array(modelIdentifier).min(2),
    ...conversationFields,
  })
  .superRefine(validateConversation);

const conversationBinding = z.object({
  id: z.uuid(),
  sessionId: z.string().min(MIN_IDENTIFIER_LENGTH),
});
export {
  conversationBinding,
  createConversationInput,
  eveForkInput,
  eveForkKind,
};
export type { EveForkInput, EveForkKind };
