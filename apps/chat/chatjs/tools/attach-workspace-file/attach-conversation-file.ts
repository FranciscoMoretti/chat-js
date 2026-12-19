import type { WorkflowStepToolContext } from "eve/tools";
import type { z } from "zod";
import {
  authorizeConversationFileAccess,
  eveGeneratedFileUploader,
} from "@/chatjs/integrations/chat/generated-files";
import { attachSandboxFile } from "./attach";
import type { attachWorkspaceFileInput } from "./schemas";

/** Application boundary shared by tools and durable workflows publishing sandbox files. */
export const attachConversationFile = async (
  input: z.infer<typeof attachWorkspaceFileInput>,
  context: Readonly<WorkflowStepToolContext>
) => {
  await authorizeConversationFileAccess(context);
  return await attachSandboxFile(input, {
    sandbox: await context.getSandbox(),
    upload: eveGeneratedFileUploader(context),
    signal: context.abortSignal,
  });
};
