import { createHmac, timingSafeEqual } from "node:crypto";
import { getEveEnv } from "@/lib/eve/connection-env";

const MAXIMUM_CREDENTIAL_CHARACTERS = 2048;
const SIGNED_CREDENTIAL_PART_COUNT = 2;

const signature = (purpose: string, payload: string): Buffer =>
  createHmac("sha256", getEveEnv().EVE_GATEWAY_SECRET)
    .update(`chatjs:${purpose}:${payload}`)
    .digest();

/** The issuer owns the claims schema and expiry. The gateway key stays on the server. */
export const signSessionClaims = (purpose: string, claims: object): string => {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${signature(purpose, payload).toString("base64url")}`;
};

export const verifySessionClaims = (
  purpose: string,
  token: string | null
): unknown => {
  if (
    token === null ||
    token === "" ||
    token.length > MAXIMUM_CREDENTIAL_CHARACTERS
  ) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== SIGNED_CREDENTIAL_PART_COUNT) {
    return null;
  }
  const [payload, supplied] = parts;
  const actual = Buffer.from(supplied, "base64url");
  const expected = signature(purpose, payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
};
