import { z } from "zod";
import {
  getDeletingEveConversationForSession,
  ownsEveSession,
  readEveSessionMapping,
} from "@/lib/db/eve-session-binding";
import { getEveSubagent } from "@/lib/db/eve-subagents";
import { parseDeletionSessionRequest } from "../deletion-policy";
import { parseSessionRequest } from "../request-policy";

const accessRequest = z.strictObject({
  ownerId: z.string().regex(/^\S+$/u),
  method: z.enum(["GET", "POST"]),
  path: z.string(),
  deletion: z.boolean(),
  reservationId: z.uuid().optional(),
});
const compactionPath =
  /^\/eve\/v1\/session\/(?<sessionId>[A-Za-z0-9_-]+)\/compact$/u;

const ownsReservation = async (
  ownerId: string,
  reservationId: string
): Promise<boolean> => {
  const reservation = await readEveSessionMapping({ reservationId });
  return (
    reservation?.id === reservationId &&
    reservation.ownerId === ownerId &&
    ["creating", "uncertain", "bound"].includes(reservation.state)
  );
};

// Only the authenticated worker can request this decision. Never return
// conversation metadata or reuse the result for a subsequent operation.
export const authorizeChatAccess = async (input: unknown): Promise<boolean> => {
  const request = accessRequest.safeParse(input);
  if (!request.success) {
    return false;
  }
  const { ownerId, method, path, deletion, reservationId } = request.data;
  if (deletion) {
    const sessionId = parseDeletionSessionRequest(path, method);
    return (
      reservationId === undefined &&
      sessionId !== null &&
      Boolean(await getDeletingEveConversationForSession(ownerId, sessionId))
    );
  }
  if (reservationId !== undefined) {
    return (
      method === "POST" &&
      path === "/eve/v1/session" &&
      (await ownsReservation(ownerId, reservationId))
    );
  }
  const sessionId =
    parseSessionRequest(path, method)?.sessionId ??
    (method === "POST"
      ? compactionPath.exec(path)?.groups?.sessionId
      : undefined);
  if (sessionId === undefined) {
    return false;
  }
  if (await ownsEveSession(ownerId, sessionId)) {
    return true;
  }
  // Child bindings grant internal stream reads only, including final usage
  // reconciliation while their root is being deleted.
  return (
    method === "GET" &&
    path === `/eve/v1/session/${sessionId}/stream` &&
    Boolean(await getEveSubagent(ownerId, sessionId))
  );
};
