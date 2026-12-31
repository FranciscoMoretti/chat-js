import { createHash } from "node:crypto";
import { z } from "zod";

export const githubSenderSchema = z.object({
  id: z.number().int().positive(),
  login: z.string().regex(/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/u),
});

export const threadPath = "/eve/v1/board-threads";
export const threadId = z.string().regex(/^(?:[1-9]\d*|msg_[a-zA-Z0-9_-]+)$/u);

export const destinationSchema = z.object({
  workspace: z.uuid(),
  userId: z.string().min(1),
  membershipId: z.string().min(1),
  agentId: z.uuid().optional(),
});
export const wakeContext = z.object({
  board: z
    .strictObject({
      thread: threadId,
      destination: destinationSchema.optional(),
      githubSender: githubSenderSchema.optional(),
      participant: z.string().min(1).optional(),
      directMention: z.boolean().optional(),
      ambient: z.literal(true).optional(),
    })
    .refine(
      ({ destination, participant, githubSender }) =>
        [destination, participant, githubSender].filter(Boolean).length <= 1
    ),
});

const sessionKey = (parts: string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
// A credential can rotate and a sender can change. Neither identifies a
// conversation. External participants remain separated from team sessions.
export const threadAddress = (
  { thread, destination, participant }: z.infer<typeof wakeContext>["board"],
  board: string
) =>
  sessionKey([
    board,
    destination?.workspace ?? "team",
    destination?.agentId ?? "agent",
    thread,
    participant ?? "",
  ]);

// Preserve the authenticated credential (including real OIDC identities).
// EVE's byPrincipal includes issuer, but ignores custom auth attributes.
export const threadIdentity = <
  T extends { principalType: string; issuer?: string },
>(
  caller: T,
  address: string
) =>
  caller.principalType === "service"
    ? { ...caller, issuer: `board-thread:${address}` }
    : caller;

// EVE returns a new, ignored receipt on replay. Keep an operation identity
// that also names the first consumed delivery after a lost response.
export const operationKey = (address: string, cursor: string) =>
  sessionKey([address, cursor]);

export const threadReceipt = z.strictObject({
  address: z.string().min(1),
  sessionId: z.string().min(1),
  deliveryId: z.string().min(1),
  operation: z.string().length(64),
});

export const threadStatus = z.discriminatedUnion("status", [
  z.object({ status: z.literal("running"), turnId: z.string().min(1) }),
  z.object({
    status: z.enum(["starting", "completed", "failed", "cancelled"]),
  }),
]);

// Callback targets are pinned at setup, never supplied in a delivery.
export const serviceOrigin = (value: string | undefined) => {
  const url = URL.parse(value ?? "");
  if (
    !url ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    (value !== url.origin && value !== `${url.origin}/`)
  ) {
    throw new Error("Use an HTTPS service origin, or HTTP on loopback.");
  }
  return url.origin;
};

export const boardOperation = z.strictObject({
  sessionId: threadReceipt.shape.sessionId,
  operation: threadReceipt.shape.operation,
  action: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("model") }),
    z.strictObject({ kind: z.literal("verify") }),
    z.strictObject({
      kind: z.literal("reply"),
      answer: z.string().trim().min(1).max(64_000),
    }),
  ]),
});
export type BoardAction = z.infer<typeof boardOperation>["action"];
