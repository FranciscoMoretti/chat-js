import { isDeepStrictEqual } from "node:util";
import { chatBindings } from "../chat-ready";
import { authorizeChatAccess } from "./access";
import { confirmChatBinding } from "./binding";
import { authorizeProfileCommand } from "../profile-auth";
import { checkDatabase } from "../../db/health";
import { z } from "zod";

export const chatOperation = z.enum([
  "access",
  "binding",
  "ready",
  "history",
  "files",
  "activity",
  "policy",
  "billing",
  "profile",
]);
export type ChatOperation = z.infer<typeof chatOperation>;

export const executeChatOperation = async (
  operation: ChatOperation,
  input: unknown,
  signal?: AbortSignal
): Promise<unknown> => {
  signal?.throwIfAborted();
  // Keep billing, storage and installed app plugins out of the initial binding path.
  switch (operation) {
    case "access": {
      return await authorizeChatAccess(input);
    }
    case "binding": {
      return await confirmChatBinding(input, signal);
    }
    case "history": {
      const { chatHistory } = await import("./history");
      return await chatHistory(input);
    }
    case "files": {
      const { chatFiles } = await import("./files");
      return await chatFiles(input, signal);
    }
    case "activity": {
      const { chatActivity } = await import("./activity");
      return await chatActivity(input, signal);
    }
    case "billing": {
      const { chatBilling } = await import("./billing");
      return await chatBilling(input, signal);
    }
    case "profile": {
      return await authorizeProfileCommand(input, signal);
    }
    case "policy": {
      const { chatPolicy } = await import("./policy");
      return await chatPolicy(input);
    }
    case "ready": {
      if (!isDeepStrictEqual(input, await chatBindings())) {
        return false;
      }
      await checkDatabase();
      return true;
    }
    default: {
      throw new Error("Unknown Chat operation.");
    }
  }
};
