import { repoChannels } from "@/integrations/factory/lib/board/channels";
import { slackChannels } from "@/integrations/factory/lib/board/factory";
import { verifyVercelOidc } from "eve/channels/auth";
import { auth } from "@/lib/auth";
import { boardMembership } from "@/integrations/factory/lib/board-membership";
import { directGitHubConfig } from "@/integrations/factory/hosting/direct-github";
import { selfHostedBoard, verifyBoardWorker } from "@/integrations/factory/lib/local-board";
import { check } from "@/integrations/factory/lib/launcher";
import { repoName } from "@/integrations/factory/lib/onboard";
import { stepsView } from "@/integrations/factory/lib/setup";

// The setup page's steps, checked now, for the agent's setup_steps tool: the page's own tasks, so
// the agent never guesses at them, and with `?repo=<owner>/<repo>`, whether the GitHub app is on
// that repo, as this deployment sees it.

export async function GET(request: Request): Promise<Response> {
  const credential = request.headers.get("authorization")?.match(/^Bearer (.+)$/iu)?.[1] ?? null;
  const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
  const vercel = !selfHostedBoard && credential && !verifyBoardWorker(credential)
    ? await verifyVercelOidc(credential)
    : null;
  const worker = verifyBoardWorker(credential) ||
    (vercel?.ok && vercel.sessionAuth.principalType === "runtime");
  if (!worker && (!session?.user || boardMembership(session.user) !== "owner")) {
    return Response.json({ error: { code: "forbidden", message: "Factory owner access is required." } }, { status: 403 });
  }
  const asked = new URL(request.url).searchParams.get("repo");
  const repo = asked === null ? null : repoName(asked);
  if (asked !== null && !repo) return Response.json({ error: { code: "bad_repo", message: "name a repo as GitHub writes it: owner/repo" } }, { status: 400 });
  if (selfHostedBoard) {
    const mapping = repo && Object.entries(repoChannels).find(([name]) => name.toLowerCase() === repo.toLowerCase());
    return Response.json({
      steps: [{
        title: "GitHub App",
        done: Boolean(directGitHubConfig()),
        tasks: [{ label: "Configure the Factory GitHub App, install it on the mapped repository and point its webhook at /api/board/webhooks/github." }],
      }],
      ...(repo && { asked: mapping
        ? { onboarded: true, repo: mapping[0], channel: mapping[1] }
        : { onboarded: false, repo, app: null } }),
    });
  }
  const { result } = await check(new URL(request.url).host);
  if (result.open) return Response.json({ steps: [result.task] });
  return Response.json(stepsView(result, { repoChannels, slackChannels }, repo));
}
