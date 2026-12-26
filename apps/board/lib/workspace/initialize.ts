import { eq } from "drizzle-orm";
import { seedDemo } from "./seed-demo";
import { getDb } from "../db/client";
import { user } from "../db/auth-schema";
import { boardAccount } from "../board-account";
import { workspaces } from "./schema";
import { legacyId } from "./policy";
import { prefixFor } from "./store";
import { profileRequest } from "./board";

const seed = async (id: string, owner: string, demo: boolean) => {
  const home = prefixFor(id);
  const write = async (
    handle: string,
    path: string,
    data: object
  ): Promise<unknown> => {
    const response = await profileRequest(id, { handle }, path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      throw new Error(
        `Could not initialize Board ${path} (${response.status})`
      );
    }
    return await response.json();
  };
  for (const name of ["general", "engineering", "design"]) {
    // eslint-disable-next-line no-await-in-loop -- Keep the channel creation order stable.
    await write(owner, "/channels", { path: home + name });
  }
  if (demo) {
    await seedDemo(id, owner, write);
  }
};

export const initializeWorkspace = async (id: string) => {
  if (id === legacyId) {
    return;
  }
  const [row] = await getDb()
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, id));
  if (row.initialized) {
    return;
  }
  const [owner] = await getDb()
    .select()
    .from(user)
    .where(eq(user.id, row.ownerId));
  const profile = await boardAccount(owner);
  // Serialize bootstrap across processes. Stable SDK post keys tolerate a retry
  // after the backend accepted a write but the app transaction rolled back.
  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, id))
      .for("update");
    if (current.initialized) {
      return;
    }
    await seed(id, profile.handle, current.demo);
    await tx
      .update(workspaces)
      .set({ initialized: true })
      .where(eq(workspaces.id, id));
  });
};
