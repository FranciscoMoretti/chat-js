import { z } from "zod";
import { resolveEveBranchHistory } from "../../db/eve-branch-history";

const historyRequest = z.strictObject({
  ownerId: z.string().regex(/^\S+$/u),
  reservationId: z.uuid(),
});

/** Only Chat can supply a captured prefix. Recheck ownership and state on replay. */
export const chatHistory = async (input: unknown) => {
  const identity = historyRequest.parse(input);
  const capture = await resolveEveBranchHistory(
    identity.ownerId,
    identity.reservationId
  );
  // Keep empty positions for lineage, but leave private app metadata in Chat.
  return {
    ...identity,
    messages:
      capture?.messages.map(({ role, parts }) => ({ role, parts })) ?? null,
  };
};
