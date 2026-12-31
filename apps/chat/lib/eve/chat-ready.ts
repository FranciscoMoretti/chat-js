import { gatewayType } from "@/chatjs/providers/gateway-defaults";
import { installedToolNames } from "@/chatjs/generated/installed-tools";
import { workerApi } from "./worker-endpoint";

export const chatReadyPath = `${workerApi}/chat/ready`;
export const chatModelsPath = `${workerApi}/chat/models`;

// Compare only the bindings used across this channel. An independent Board
// channel or a web-only plugin can be added without changing this contract.
export const chatBindings = async () => {
  const { installedSessionProfiles } =
    await import("@/chatjs/generated/installed-session-profiles");
  return {
    gateway: gatewayType,
    tools: [...installedToolNames].toSorted(),
    authenticators: installedSessionProfiles
      .filter((profile) => profile.authenticate !== undefined)
      .map((profile) => profile.authenticator),
  };
};
