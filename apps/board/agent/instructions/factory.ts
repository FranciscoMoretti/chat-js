import { defineDynamic } from "eve";
import { defineInstructions } from "eve/instructions";
import { envVarsPage, projectOf } from "../../lib/project";
import { authenticatedBoardThread } from "../lib/board/session";
import { ownToken } from "../../lib/board/identity";
import {
  INSTRUCTIONS,
  repositoryGuidance,
  secrets,
} from "../lib/factory/instructions";
import { productionEnvironment } from "../sandbox";

// The instructions, with the thread the session is for, and where this project keeps its secrets:
// the page is named from the deployment's own token, a dev server's from the one it pulled.
export default defineDynamic(async (ctx) => {
  const thread = authenticatedBoardThread(ctx.session);
  if (thread === undefined || thread === "") {
    return null;
  }
  const token =
    (await ownToken().catch(() => null)) ?? process.env.VERCEL_OIDC_TOKEN ?? "";
  return defineInstructions({
    content: `${INSTRUCTIONS}\n\n${repositoryGuidance(productionEnvironment !== undefined)}\n\n${secrets(envVarsPage(projectOf(token)))}`,
  });
});
