import type { CreationContribution } from "@/lib/conversations/creation-contract";
import { eveResponseGroupInput } from "../response-group-input";
import { resolveModelGroup } from "../create-response-group";

const creationHandler: CreationContribution = {
  parse(input) {
    return input !== null && typeof input === "object" && "modelIds" in input
      ? { status: "handled", value: eveResponseGroupInput.parse(input) }
      : { status: "declined" };
  },
  prepare(input, modelIds, saved) {
    if (saved) {
      const comparison = "modelIds" in saved;
      if (comparison !== modelIds.length > 1) {
        throw new Error(
          comparison
            ? "Recover the saved comparison before starting another request."
            : "Recover the saved conversation before starting a comparison."
        );
      }
      return comparison
        ? { status: "handled", value: saved }
        : { status: "declined" };
    }
    return modelIds.length > 1
      ? {
          status: "handled",
          value: eveResponseGroupInput.parse({ ...input, modelIds }),
        }
      : { status: "declined" };
  },
  async resolve(storage, ownerId, operation) {
    return "modelIds" in operation
      ? {
          status: "handled",
          value: await resolveModelGroup(storage, ownerId, operation),
        }
      : { status: "declined" };
  },
};

export default creationHandler;
