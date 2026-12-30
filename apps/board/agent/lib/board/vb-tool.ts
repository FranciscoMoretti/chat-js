import { createHash } from "node:crypto";
import type { Board } from "@vercel/board";
import { vb } from "@vercel/board/cli";
import { z } from "zod";
import { agentProfile } from "../../../lib/local-board.ts";
import { channel } from "../../../lib/project.ts";

// Run vb as the agent profile in the function so Board can sync typing and reads to Slack.
// Attachment and download paths refer to the sandbox.

export const inputSchema = z.object({
  args: z
    .array(z.string())
    .describe(
      'vb\'s arguments, one per item, as you\'d type them after vb: ["read", "42"], ["reply", "42", "on it", "--attach", "~/shot.png"], ["label", "42", "kind=bug"], ["channels", "workspace"].'
    ),
});

/** The agent can read, post, react and label in this workspace's channels. */
export const AGENT_CAN = {
  [`${channel()}/`]: ["read", "post", "react", "label"],
} as const;

/**
 * Give the agent an assignable identity with narrower permissions than the deployment.
 */
export const agentBoard = (board: Board): Board =>
  board.as(agentProfile, { can: AGENT_CAN });

/** Only a canonical post to a channel in our namespace starts a thread unambiguously. */
export const directTurnRefusals = (args: readonly string[]) =>
  args[0] === "post" && args[1]?.startsWith(`${channel()}/`)
    ? ["reply"]
    : ["reply", "post"];

/** The sandbox's home, where clones and skills live. */
export const SANDBOX_HOME = "/home/vercel-sandbox";

/** A path as the model writes it: `~/…` and `$HOME/…` are in the sandbox's home, as its file tools read them. */
export const sandboxPath = (path: string, home = SANDBOX_HOME) =>
  path.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/u, home);

/** The sandbox's files, for --attach and download. */
export interface SandboxFiles {
  readBinaryFile: (options: { path: string }) => PromiseLike<Uint8Array | null>;
  writeBinaryFile: (options: {
    path: string;
    content: Uint8Array;
  }) => PromiseLike<void>;
}

/**
 * Runs a vb command as the agent, and says what it printed, as bash would: stdout, then stderr, then
 * a failure's exit code. The board enforces handle permissions and
 * vb() itself answers `tail` and `wait`, which stream, with a usage error when it's given no signal.
 * Each call runs on a handle of its own, maybe on another instance, so the task claims it takes carry
 * a token derived from `holder`, the board thread the session works on: the call that settles one
 * derives the same token, with no store, and so does the thread's next session when this one ends.
 * The board takes 32 bytes, so it's the SHA-256 of `holder`.
 */
export const runVb = async (
  board: Board,
  args: string[],
  files: () => Promise<SandboxFiles>,
  holder: string,
  refuse?: string[]
): Promise<{ ok: boolean; text: string }> => {
  const { code, stdout, stderr } = await vb(board, args, {
    // Hosted Board does not guarantee per-profile edit/delete isolation.
    // Message changes go through the app's author check, never model commands.
    refuse: ["edit", "delete", ...(refuse ?? [])],
    claimToken: createHash("sha256").update(holder).digest("base64url"),
    readFile: async (path) => {
      const sandbox = await files();
      return await sandbox.readBinaryFile({ path: sandboxPath(path) });
    },
    writeFile: async (path, content, options?: { exclusive?: boolean }) => {
      const sandbox = await files();
      const at = sandboxPath(path);
      // vb asks for this when the name came from the attachment: never replace a file the sandbox has.
      if (
        options?.exclusive === true &&
        (await sandbox.readBinaryFile({ path: at })) !== null
      ) {
        throw Object.assign(new Error(`${path} already exists`), {
          code: "EEXIST",
        });
      }
      await sandbox.writeBinaryFile({ path: at, content });
    },
  });
  const text =
    [stdout.trimEnd(), stderr.trimEnd(), code === 0 ? "" : `(exit ${code})`]
      .filter(Boolean)
      .join("\n") || "(no output)";
  return { ok: code === 0, text };
};
