import type { TurnContribution, TurnDestinations } from "./creation-contract";

/** Both destinations are bound to the branch selected in the conversation. */
export const createTurnSubmitter =
  (contribute?: TurnContribution) =>
  async (
    modelIds: readonly string[],
    destinations: TurnDestinations
  ): Promise<void> => {
    if (contribute) {
      const result = await contribute(modelIds, {
        forkFromHere: destinations.forkFromHere,
      });
      if (result.status !== "declined") {
        return;
      }
    }
    await destinations.sendToSession(modelIds[0]);
  };
