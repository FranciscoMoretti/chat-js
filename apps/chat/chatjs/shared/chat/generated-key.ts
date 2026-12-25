import { createHash } from "node:crypto";

export const generatedKey = (branchId: string, idempotencyKey: string) =>
  createHash("sha256")
    .update(JSON.stringify([branchId, idempotencyKey]))
    .digest("base64url")
    .slice(0, 24);
