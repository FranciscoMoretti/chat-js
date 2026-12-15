import type { TurnContribution } from "@/lib/eve/creation-contract";

export const submitTurn: TurnContribution = async (modelIds, destinations) => {
  if (modelIds.length <= 1) {
    return { status: "declined" };
  }
  await destinations.forkFromHere(modelIds);
  return { status: "handled" };
};
