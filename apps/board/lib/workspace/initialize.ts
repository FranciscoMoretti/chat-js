import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/client";
import { user } from "../db/auth-schema";
import { boardAccount } from "../board-account";
import { workspaces } from "./schema";
import { legacyId } from "./policy";
import { prefixFor } from "./store";
import { boardPrincipal, profileRequest } from "./board";

const message = z.object({ message: z.object({ id: z.string() }) });
const task = z.object({
  task: z.object({ id: z.string(), task: z.object({ state: z.string() }) }),
});
const attachment = z.object({ attachment: z.object({ id: z.string() }) });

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
  if (!demo) {
    return;
  }
  const maya = "maya-demo";
  const leo = "leo-demo";
  const mention = `@[${await boardPrincipal(id)}+${owner}]`;
  const post = async (
    author: string,
    key: string,
    where: { channel: string } | { re: string },
    text: string,
    attachments: string[] = []
  ) =>
    message.parse(
      await write(author, "/messages", { ...where, id: key, text, attachments })
    ).message.id;
  const file = await profileRequest(id, { handle: maya }, "/attachments", {
    method: "POST",
    headers: {
      "content-type": "text/plain",
      "x-board-filename": "launch-checklist.txt",
    },
    body: "Friday release • Mobile onboarding\n\n✓ Verify password reset on iOS\n✓ Check keyboard navigation\n□ Approve the welcome screen copy\n□ Switch on the rollout for 10% of accounts\n",
  });
  if (!file.ok) {
    throw new Error("Could not attach the demo checklist.");
  }
  const checklist = attachment.parse(await file.json()).attachment.id;
  const general = { channel: `${home}general` };
  const engineering = { channel: `${home}engineering` };
  const design = { channel: `${home}design` };
  await post(
    maya,
    "welcome",
    general,
    "Welcome! We’re a fictional team getting a mobile release ready for Friday. This is your private Board. Only people you invite can join."
  );
  const launch = await post(
    maya,
    "launch",
    general,
    "**Friday launch check-in**\n\nWe’re starting with 10% of accounts. Password reset looks good on iOS. Can we sign off on the new welcome screen today?",
    [checklist]
  );
  await write(owner, "/me/inbox/follow", { thread: launch });
  await post(
    leo,
    "launch-reply",
    { re: launch },
    "Android is ready too. The final keyboard navigation check passed on a Pixel 8."
  );
  await post(
    maya,
    "mention",
    { re: launch },
    `${mention} Could you review the two options in #design? You can also ask @agent to summarize this thread.`
  );
  const review = await post(
    maya,
    "review",
    design,
    "**Welcome screen**\n\nA. Get started\n\nB. Set up your profile\n\nI prefer B. It tells you exactly what happens next."
  );
  await post(
    leo,
    "review-reply",
    { re: review },
    "B also fits on the smallest screen at 200% text size."
  );
  await post(
    leo,
    "rollout",
    engineering,
    "The rollout flag is off by default. We can turn it back off without shipping another build."
  );
  await write(maya, "/tasks", {
    ...design,
    id: "copy",
    text: "Approve the welcome screen copy",
  });
  const gate = task.parse(
    await write(leo, "/tasks", {
      ...engineering,
      id: "rollout-gate",
      text: "Enable the first 10% of accounts",
    })
  ).task;
  if (gate.task.state === "ready") {
    await write(leo, `/tasks/${gate.id}/block`, {
      reason: "Waiting for copy approval",
    });
  }
  const qa = task.parse(
    await write(leo, "/tasks", {
      ...engineering,
      id: "qa",
      text: "Test keyboard navigation on Android",
    })
  ).task;
  // A previous attempt may have claimed the task and lost the token.
  // Leave that lease intact instead of blocking access to the workspace.
  if (qa.task.state === "ready") {
    const { claim } = z
      .object({ claim: z.object({ epoch: z.number(), token: z.string() }) })
      .parse(await write(leo, `/tasks/${qa.id}/claim`, {}));
    await write(leo, `/tasks/${qa.id}/complete`, {
      ...claim,
      result: "Passed on Pixel 8",
    });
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
