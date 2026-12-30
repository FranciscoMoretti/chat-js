import { defineDynamic } from "eve";
import { authenticatedBoardThread } from "../lib/board/session";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { boardInternalOrigin, ownToken } from "../../lib/board/identity.ts";

const setupSteps = defineTool({
  description:
    "The factory's setup, checked now. `steps`: setup sections for the selected hosting and integrations and its tasks, done or not, with the exact commands and links. `repos`: how many are onboarded, and how many more the GitHub app is on (`waiting`). With `repo`, `asked` says where that repo shows when it's onboarded already, or whether the GitHub app is on it (`app`: true, false, or null when that couldn't be told), which your own GitHub access can't tell. A mapping or installation here does not verify that the current thread has a working credential or permission for a write. Use it whenever someone asks about setting the factory up, and quote its commands as they are.",
  inputSchema: z.object({
    repo: z
      .string()
      .optional()
      .describe(
        "A repo to ask about, as owner/name: whether it's onboarded, or whether the GitHub app is on it."
      ),
  }),
  async execute({ repo }, ctx) {
    if (authenticatedBoardThread(ctx.session) === undefined) {
      return "Setup checks require an authenticated Board thread.";
    }
    // This deployment's own setup-check endpoint. Its OIDC token gets the call through
    // Deployment Protection, which trusts a project's calls to its own environment.
    const token = await ownToken();
    const response = await fetch(
      `${boardInternalOrigin()}/api/launcher/steps${repo !== undefined && repo !== "" ? `?repo=${encodeURIComponent(repo)}` : ""}`,
      {
        headers:
          token !== null && token !== ""
            ? {
                authorization: `Bearer ${token}`,
                "x-vercel-trusted-oidc-idp-token": token,
              }
            : {},
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      }
    );
    const body = await response.text();
    return response.ok ? body : `The setup checks answered ${response.status}.`;
  },
});

export default defineDynamic((ctx) =>
  authenticatedBoardThread(ctx.session) === undefined ? null : setupSteps
);
