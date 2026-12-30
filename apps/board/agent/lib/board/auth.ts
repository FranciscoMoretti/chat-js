import { extractBearerToken, verifyVercelOidc } from "eve/channels/auth";
import type { AuthFn } from "eve/channels/auth";
import {
  boardPrincipalId,
  usesBoardServiceAuth,
  verifyBoardWake,
} from "../../../lib/local-board";

import { boardRuntime } from "./session";

export const authenticateBoardWake: AuthFn = async (request) => {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (usesBoardServiceAuth()) {
    if (!verifyBoardWake(token)) {
      return null;
    }
    return {
      principalId: boardPrincipalId,
      principalType: "service",
      authenticator: "board",
      attributes: {},
    };
  }
  const verified = await verifyVercelOidc(token);
  return verified.ok && boardRuntime(verified.sessionAuth)
    ? verified.sessionAuth
    : null;
};
