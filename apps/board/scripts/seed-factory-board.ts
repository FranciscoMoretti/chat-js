import { board } from "@vercel/board";
import { agentBoard } from "../integrations/factory/agent/lib/vb-tool.ts";
import {
  factoryPrincipal,
  agentProfile,
  isLocalBoard,
  localBoardConnection,
} from "../integrations/factory/lib/local-board.ts";
import { channel } from "../integrations/factory/lib/project.ts";

if (!isLocalBoard()) {
  throw new Error("Set FACTORY_LOCAL_BOARD=1 to seed the local SQLite Board.");
}

Object.assign(process.env, localBoardConnection());
const worker = agentBoard(board());
const identity = await worker.me().catch((cause: unknown) => {
  throw new Error("Start Factory with bun run dev before seeding its local Board.", { cause });
});
if (identity.actor !== `${factoryPrincipal}+${agentProfile}`) {
  throw new Error("The seed must connect as the live Factory worker.");
}

const { channels } = await worker.channels();
if (channels.length === 0) {
  // A profile changes who appears on the sample messages while keeping the worker's credential.
  const maintainer = worker.as("ada");
  const web = channel("web");
  const docs = channel("docs");
  const workbench = channel("rsi");

  const { task: fix } = await worker.tasks.create(web, {
    text: "**Fix missing social previews**\n\nPosts without a cover image show a broken social preview.",
  });
  const claim = await worker.tasks.claim(fix.id);
  await worker.reply(
    fix.id,
    "Reproduced it locally. Posts without a cover now use the default social image."
  );
  await maintainer.reply(fix.id, "The fallback looks good. Ship it.");
  await worker.reply(
    fix.id,
    "The production check passed. Posts without a cover now render the default image."
  );
  await claim?.complete("Verified the fallback image.");

  const { task: decision } = await worker.tasks.create(web, {
    text: "**Choose how long titles wrap**\n\nShould a title in the social preview wrap to two lines or truncate on one?\n\nOnce a maintainer decides, record the chosen rule and complete this task so the publishing guide can be updated.",
  });
  await worker.tasks.block(
    decision.id,
    "Should long titles wrap to two lines or truncate on one?",
    {
      kind: "needs_input",
    }
  );
  await worker.reply(
    decision.id,
    "At 320 px, wrapping keeps the full title visible. Truncation keeps every preview the same height."
  );

  const demo = await maintainer.post(
    web,
    "**What should previews include?**\n\nI’m collecting feedback on the site name and date in the social card."
  );
  await worker.reply(
    demo.id,
    "The date is available on most posts. We can hide it when the field is empty."
  );
  await worker.tasks.create(docs, {
    text: "**Document social image defaults**\n\nAdd the fallback rules to the publishing guide.",
    needs: [decision.id],
  });
  await maintainer.post(
    docs,
    "**Publishing guide**\n\nDrop questions about the new template here."
  );
  await maintainer.post(
    workbench,
    "**Welcome to Factory**\n\nDiscuss how the agent works and suggest changes here."
  );
}
