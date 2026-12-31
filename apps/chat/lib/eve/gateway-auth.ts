import { parseEveCopySeed } from "./copy-seed";
import type { SessionAuthentication } from "@/chatjs/core/session/contracts";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import { timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { frontendToolsSchema } from "@/lib/ai/types";
import { callChatApp } from "./call-chat-app";
import { getEveEnv } from "./connection-env";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { loadEveModelDefinition } from "./model-selection";

const creationCommand = z.object({ operationId: z.uuid() });

const readGatewayAttributes = async (
  request: ReadonlyNativeSurface<Request>,
  ownerId: string
): Promise<Record<string, string> | null> => {
  const path = new URL(request.url).pathname;
  const { method } = request;
  const deletion = request.headers.get("x-chatjs-deletion") === "1";
  const attributes: Record<string, string> = {};
  if (path === "/eve/v1/session" && method === "POST") {
    const command = creationCommand.safeParse(
      await request
        .clone()
        .json()
        .catch(() => null)
    );
    if (!command.success) {
      return null;
    }
    // Bind the authenticated command to Chat's reservation, never a header.
    attributes.chatjsReservationId = command.data.operationId.toLowerCase();
  }
  const authorized = await callChatApp(
    "access",
    {
      ownerId,
      method,
      path,
      deletion,
      reservationId: attributes.chatjsReservationId,
    },
    request.signal
  );
  if (authorized !== true) {
    return null;
  }
  const modelId = request.headers.get("x-chatjs-model") ?? undefined;
  if (isNonEmptyString(modelId)) {
    await loadEveModelDefinition(modelId);
  }
  const toolHeader = request.headers.get("x-chatjs-tool");
  const selectedTool = frontendToolsSchema
    .optional()
    .safeParse(toolHeader ?? undefined);
  if (!selectedTool.success) {
    return null;
  }
  if (selectedTool.data !== undefined) {
    attributes.selectedTool = selectedTool.data;
  }
  if (isNonEmptyString(modelId)) {
    attributes.modelId = modelId;
  }
  return attributes;
};

const gatewayCredential = (
  request: ReadonlyNativeSurface<Request>
): "unconfigured" | "matched" | "unmatched" => {
  // A shared worker can serve other channels with Chat disconnected.
  let secret: string;
  try {
    secret = getEveEnv().EVE_GATEWAY_SECRET;
  } catch (error) {
    if (
      error instanceof z.ZodError &&
      error.issues.some((issue) => issue.path[0] === "EVE_GATEWAY_SECRET")
    ) {
      return "unconfigured";
    }
    throw error;
  }
  if (!secret) {
    return "unconfigured";
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? "matched"
    : "unmatched";
};

export const matchesGatewayCredential = (
  request: ReadonlyNativeSurface<Request>
): boolean => gatewayCredential(request) === "matched";

export const authenticateEveGateway = async (
  request: ReadonlyNativeSurface<Request>,
  otherIdentity?: () => Promise<SessionAuthentication | null>
): Promise<SessionAuthentication | null> => {
  // A recognized gateway credential is never passed to another authenticator,
  // even if the operation fails its owner or reservation check.
  const credential = gatewayCredential(request);
  if (credential === "unconfigured") {
    return null;
  }
  if (credential === "unmatched") {
    return (await otherIdentity?.()) ?? null;
  }
  const owner = request.headers.get("x-chatjs-owner");
  if (!isNonEmptyString(owner)) {
    return null;
  }
  const attributes = await readGatewayAttributes(request, owner);
  if (!attributes) {
    return null;
  }
  return {
    attributes,
    authenticator: "chatjs-gateway",
    issuer: "chatjs",
    principalId: owner,
    principalType: "user",
    subject: owner,
  };
};

const historyResponse = z.strictObject({
  ownerId: z.string(),
  reservationId: z.uuid(),
  messages: z.unknown(),
});

export const readAccountHistory = async (
  caller:
    | { authenticator: string; principalId: string; principalType: string }
    | null
    | undefined,
  reservationId: string
) => {
  if (
    caller?.authenticator !== "chatjs-gateway" ||
    caller.principalType !== "user" ||
    !caller.principalId
  ) {
    throw new Error("Branch history requires an authenticated owner.");
  }
  const ownerId = caller.principalId;
  const history = historyResponse.parse(
    await callChatApp("history", { ownerId, reservationId })
  );
  if (history.ownerId !== ownerId || history.reservationId !== reservationId) {
    throw new Error("Branch history does not match this reservation.");
  }
  return history.messages === null
    ? null
    : parseEveCopySeed({ messages: history.messages });
};
