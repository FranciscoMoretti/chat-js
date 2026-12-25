import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { boardAccounts } from "../account-schema";
import { getDb } from "../db/client";
import { user } from "../db/auth-schema";
import { boardPrincipal, profileRequest } from "./board";
import { legacyId } from "./policy";

const pending = z.object({
  schedules: z.array(
    z.object({
      id: z.string(),
      state: z.string(),
      by: z.object({ actor: z.string() }),
    })
  ),
});

// The native scheduler owns already submitted messages. Resolve the revoked
// account's bound profile server-side and cancel only that actor's pending jobs.
export const cancelMemberSchedules = async (email: string) => {
  const accounts = await getDb()
    .select({ handle: boardAccounts.handle })
    .from(boardAccounts)
    .innerJoin(user, eq(user.id, boardAccounts.userId))
    .where(eq(sql`lower(${user.email})`, email));
  if (!accounts.length) {
    return;
  }
  const principal = await boardPrincipal(legacyId);
  await Promise.all(
    accounts.map(async (profile) => {
      const actor = `${principal}+${profile.handle}`;
      const list = await profileRequest(
        legacyId,
        profile,
        `/schedules?by=${encodeURIComponent(actor)}`
      );
      if (!list.ok) {
        throw new Error("Schedule lookup failed.");
      }
      const page = pending.parse(await list.json());
      const jobs = page.schedules.filter(
        (job) => job.state === "pending" && job.by.actor === actor
      );
      for (const job of jobs) {
        // oxlint-disable-next-line no-await-in-loop -- Bound concurrent requests to the scheduler.
        const result = await profileRequest(
          legacyId,
          profile,
          `/schedules/${encodeURIComponent(job.id)}/cancel`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          }
        );
        if (!result.ok && result.status !== 404) {
          throw new Error("Schedule cancellation failed.");
        }
      }
    })
  );
};
