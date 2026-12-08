import { directReply } from "../lib/direct-reply";
import { defineDynamic } from "eve";
import { defineInstructions } from "eve/instructions";
import { envVarsPage, projectOf } from "../../lib/project";
import { authenticatedBoardThread, threadOf } from "../lib/board";
import { NAME, ownToken } from "../lib/identity";
import { INSTRUCTIONS, repositoryGuidance, secrets } from "../lib/instructions";
import { productionEnvironment } from "../sandbox";

// The instructions, with the thread the session is for, and where this project keeps its secrets:
// the page is named from the deployment's own token, a dev server's from the one it pulled.
export default defineDynamic(async (ctx) => {
  const thread = threadOf(ctx.session);
  if (!thread) return null;
  const token = (await ownToken().catch(() => null)) ?? process.env.VERCEL_OIDC_TOKEN ?? "";
  return defineInstructions({
    content: `${INSTRUCTIONS}\n\n${repositoryGuidance(productionEnvironment !== undefined)}\n\n${secrets(envVarsPage(projectOf(token)))}\nOn the board you're ${NAME}, working on thread #${thread} only. Other threads have sessions of their own.${directReply(ctx.turn?.id) ? " This turn contains a direct mention. Answer in final text. Only use vb reply for an answer with an attachment." : ""}${authenticatedBoardThread(ctx.session) ? " Factory posts completed Deep Research reports to this thread. Once delivery succeeds, summarize the outcome without reposting the report." : ""}`,
  });
});
