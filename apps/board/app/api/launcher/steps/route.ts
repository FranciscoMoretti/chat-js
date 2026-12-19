import { repoChannels } from "@/lib/board/channels";
import { slackChannels } from "@/lib/board/factory";
import { verifyVercelOidc } from "eve/channels/auth";
import { auth } from "@/lib/auth";
import { boardMembership } from "@/lib/board-membership";
import { directGitHubConfig } from "@/hosting/direct-github";
import { selfHostedBoard, verifyBoardWorker } from "@/lib/local-board";
import { check } from "@/lib/launcher";
import { repoName } from "@/lib/onboard";
import { selfHostedSteps, stepsView } from "@/lib/setup";

// Live deployment checks for setup_steps, optionally scoped to one repository.

const canLaunch = async (request: Request) => {
  const credential =
    request.headers.get("authorization")?.match(/^Bearer (?<token>.+)$/iu)
      ?.groups?.token ?? null;
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  const vercel =
    !selfHostedBoard &&
    credential !== null &&
    credential !== "" &&
    !verifyBoardWorker(credential)
      ? await verifyVercelOidc(credential)
      : null;
  const worker =
    verifyBoardWorker(credential) ||
    (vercel?.ok === true && vercel.sessionAuth.principalType === "runtime");
  return (
    worker ||
    (session?.user !== undefined && boardMembership(session.user) === "owner")
  );
};
export const GET = async (request: Request): Promise<Response> => {
  if (!(await canLaunch(request))) {
    return Response.json(
      {
        error: {
          code: "forbidden",
          message: "Factory owner access is required.",
        },
      },
      { status: 403 }
    );
  }
  const asked = new URL(request.url).searchParams.get("repo");
  const repo = asked === null ? null : repoName(asked);
  if (asked !== null && (repo === null || repo === "")) {
    return Response.json(
      {
        error: {
          code: "bad_repo",
          message: "name a repo as GitHub writes it: owner/repo",
        },
      },
      { status: 400 }
    );
  }
  if (selfHostedBoard) {
    return Response.json(
      selfHostedSteps(repoChannels, repo, Boolean(directGitHubConfig()))
    );
  }
  const result = await check();
  return Response.json(
    stepsView(result, { repoChannels, slackChannels }, repo)
  );
};
