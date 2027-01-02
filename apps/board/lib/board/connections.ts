import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { boardConnections } from "../account-schema";
import { user } from "../db/auth-schema";
import { getDb } from "../db/client";
import { channel } from "../project";
import { isDemoDeployment } from "../workspace/demo";
import { boardMembership } from "../workspace/policy";
import { participantFor, participantGrant } from "./participants";

const fields = {
  id: boardConnections.id,
  name: boardConnections.name,
  path: boardConnections.path,
  tasks: boardConnections.tasks,
};
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const listConnections = async () =>
  await getDb()
    .select(fields)
    .from(boardConnections)
    .orderBy(boardConnections.name);

export const issueConnection = async (
  name: string,
  path: string,
  createdBy: string,
  tasks: boolean
) => {
  const token = `board_${randomBytes(32).toString("base64url")}`;
  const [connection] = await getDb()
    .insert(boardConnections)
    .values({
      id: randomUUID(),
      name,
      path,
      createdBy,
      tasks,
      digest: digest(token),
    })
    .onConflictDoNothing()
    .returning(fields);
  return connection === undefined ? null : { connection, token };
};

export const revokeConnection = async (id: string) => {
  await getDb().delete(boardConnections).where(eq(boardConnections.id, id));
};

export const authenticateParticipant = async (token: string | null) => {
  if (token === null || !/^board_[\w-]{43}$/u.test(token)) {
    return participantFor(token);
  }
  if (isDemoDeployment()) {
    return null;
  }
  const [row] = await getDb()
    .select({ ...fields, email: user.email, emailVerified: user.emailVerified })
    .from(boardConnections)
    .innerJoin(user, eq(boardConnections.createdBy, user.id))
    .where(eq(boardConnections.digest, digest(token)));
  if (
    row === undefined ||
    boardMembership(row) !== "owner" ||
    !row.path.startsWith(`${channel()}/`)
  ) {
    return null;
  }
  return participantGrant(row.id, `bot-${row.name}`, row.path, row.tasks);
};
