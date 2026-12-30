import type { UiToolName } from "@/lib/ai/types";
import { getEveConnectionOptions } from "./connection-options";
import { assertAgentConfigured } from "./readiness";

const eveRequest = async (
  owner: string,
  path: string,

  init: RequestInit = {},
  modelId?: string,
  selectedTool?: UiToolName
): Promise<Response> => {
  assertAgentConfigured();
  const connection = getEveConnectionOptions(owner);
  const headers = new Headers({
    ...connection.headers,
    authorization: `Bearer ${connection.auth.bearer}`,
  });
  if (typeof modelId === "string" && modelId !== "") {
    headers.set("x-chatjs-model", modelId);
  }
  if (typeof selectedTool === "string") {
    headers.set("x-chatjs-tool", selectedTool);
  }

  const { body } = init;
  if (
    typeof body === "string"
      ? body.length > 0
      : body !== null && body !== undefined
  ) {
    headers.set("content-type", "application/json");
  }
  const url = new URL(path, connection.baseUrl);
  if (url.origin !== new URL(connection.baseUrl).origin) {
    throw new Error(
      "Cannot send a gateway request outside the configured worker origin."
    );
  }
  return await fetch(url, {
    ...init,
    cache: "no-store",
    headers,
    redirect: "error",
  });
};
export { eveRequest };
