import { z } from "zod";
import { hasProjectSelection } from "@/chatjs/generated/installed";
import type { ChatCreationScope } from "@/chatjs/core/chat/contracts";

export const projectCreationInput = z.object({
  projectId: z.uuid().optional(),
});

export const projectSelectionAvailable = (
  projectId: string | undefined
): boolean => projectId === undefined || hasProjectSelection;

/** The original request determines draft location, independently of current membership. */
export const projectCreationScope = (
  input: unknown
): ChatCreationScope | undefined => {
  const parsed = projectCreationInput.safeParse(input);
  const projectId = parsed.success ? parsed.data.projectId : undefined;
  return projectId === undefined
    ? undefined
    : { key: `project:${projectId}`, label: "project" };
};
