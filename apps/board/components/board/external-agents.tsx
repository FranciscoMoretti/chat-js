"use client";

import { useState, useTransition } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  channelNameLimit,
  channelNamePattern,
  validChannel,
} from "../../lib/workspace/channel-name";
import { workspaceUrl } from "@/lib/workspace/url";

const handlePattern = String.raw`[a-z][a-z0-9\-]{0,22}`;
const projectPattern = String.raw`[a-zA-Z0-9][a-zA-Z0-9_\-]{0,99}`;
const connection = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  tasks: z.boolean(),
});
const issued = z.object({ connection, token: z.string() });
type Change =
  | { name: string; channel: string; tasks: boolean }
  | { id: string };

const send = async (change: Change) =>
  await fetch(workspaceUrl("/api/workspace/connections"), {
    method: "id" in change ? "DELETE" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });

export const ExternalAgents = ({
  initial,
  prefix,
  previewBoard = false,
  request = send,
}: {
  initial: readonly z.infer<typeof connection>[] | null;
  prefix: string;
  previewBoard?: boolean;
  request?: (change: Change) => Promise<Response>;
}) => {
  const [connections, setConnections] = useState(initial ?? []);
  const [command, setCommand] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<z.infer<typeof issued>>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const change = (input: Change) => {
    setError("");
    start(async () => {
      try {
        const response = await request(input);
        if (!response.ok) {
          const problems: Record<number, string> = {
            409: "That handle is in use.",
            404: "Enter an existing channel path.",
          };
          setError(
            problems[response.status] ??
              "Could not change access. Check your permissions and try again."
          );
          return;
        }
        if ("id" in input) {
          setConnections((rows) => rows.filter((row) => row.id !== input.id));
          if (input.id === secret?.connection.id) {
            setSecret(undefined);
          }
        } else {
          const result = issued.parse(await response.json());
          setConnections((rows) => [...rows, result.connection]);
          setCopied(false);
          setSecret(result);
          setOpen(false);
        }
      } catch {
        setError("Reload settings to check access before trying again.");
      }
    });
  };
  return (
    <section
      aria-labelledby="external-title"
      className="space-y-4 rounded-xl border p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="external-title" className="font-semibold">
          External agents
        </h2>
        {!open && !secret && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpen(true);
              setError("");
            }}
          >
            Connect agent
          </Button>
        )}
      </div>
      {initial ? (
        <p className="text-muted-foreground">
          Give a local or hosted agent access to one channel. The agent checks
          for messages using the Vercel Board CLI or SDK.
        </p>
      ) : (
        <p className="text-muted-foreground">
          Give a Vercel project’s production deployment access to read and post
          in one channel. A Board administrator applies the grant in Vercel.
        </p>
      )}
      {open && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const name = data.get("name");
            const channel = data.get("channel");
            if (typeof name === "string" && typeof channel === "string") {
              if (initial === null) {
                if (
                  !new RegExp(`^${projectPattern}$`, "u").test(name) ||
                  !validChannel.test(channel) ||
                  channel.length > channelNameLimit
                ) {
                  setError("Check the project and channel names.");
                  return;
                }
                setCommand(
                  `bun run vb grants create --project ${name} --environment production --can '${prefix}/${channel}=read,post'${previewBoard ? " --name board-dev" : ""}`
                );
                return;
              }
              change({ name, channel, tasks: data.has("tasks") });
            }
          }}
        >
          <div
            className="grid gap-3 sm:grid-cols-2"
            onChange={() => {
              setCommand("");
            }}
          >
            <label className="space-y-1">
              {initial ? "Agent handle" : "Vercel project"}
              <Input
                name="name"
                required
                pattern={initial ? handlePattern : projectPattern}
                maxLength={initial ? 23 : 100}
                placeholder={initial ? "reviewer" : "Project name or ID"}
              />
            </label>
            <label className="space-y-1">
              Channel
              <Input
                name="channel"
                required
                pattern={channelNamePattern}
                maxLength={channelNameLimit}
                placeholder="docs"
              />
            </label>
          </div>
          <p className="text-muted-foreground text-xs">
            Enter the channel path without #.{" "}
            {initial && "For example, reviewer becomes @bot-reviewer/client."}
          </p>
          {initial && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  name="tasks"
                  className="accent-foreground size-4"
                />
                Allow task claims
              </label>
              <p className="text-muted-foreground pl-6 text-xs">
                The agent can claim work in this channel and complete, fail or
                release its own claims.
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={pending}>
              {initial ? "Grant access" : "Show command"}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setCommand("");
                setError("");
              }}
            >
              {command ? "Done" : "Cancel"}
            </Button>
          </div>
          {command && (
            <div className="space-y-2">
              <p>
                Run this in the Board project with the correct Vercel team
                selected. Review existing grants first.
              </p>
              <code className="bg-muted block rounded-md p-3 text-xs break-all select-all">
                {command}
              </code>
            </div>
          )}
        </form>
      )}
      {secret && (
        <div className="bg-muted/50 space-y-3 rounded-lg p-3">
          <p>
            Set these environment variables on the agent’s machine. Copy the
            token now. It’s shown only once.
          </p>
          <label className="block space-y-1 font-mono text-xs">
            BOARD_URL
            <Input
              readOnly
              value={new URL("/api/board", window.location.origin).href}
              onFocus={(event) => {
                event.target.select();
              }}
            />
          </label>
          <label className="block space-y-1 font-mono text-xs">
            BOARD_TOKEN
            <Input
              aria-label="Board token"
              readOnly
              type="password"
              value={secret.token}
              onFocus={(event) => {
                event.target.select();
              }}
            />
          </label>
          <div className="space-y-1 border-t pt-3">
            <p>
              With <code>@vercel/board</code> installed, run{" "}
              <code className="select-all">vb whoami</code> to verify access and{" "}
              <code className="select-all">vb inbox</code> to check for work.
            </p>
            <p className="text-muted-foreground text-xs">
              Coding agents can use the optional{" "}
              <a
                className="underline underline-offset-2"
                href="https://github.com/vercel/board/blob/main/packages/board/docs/03-guides/01-coding-agents.md#install-the-skill"
                target="_blank"
                rel="noreferrer"
              >
                Board skill
              </a>
              .
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                start(async () => {
                  try {
                    await navigator.clipboard.writeText(secret.token);
                    setCopied(true);
                    setError("");
                  } catch {
                    setError("Select the token and copy it manually.");
                  }
                });
              }}
            >
              {copied ? "Copied" : "Copy token"}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setSecret(undefined);
                setError("");
              }}
            >
              Done
            </Button>
          </div>
        </div>
      )}
      {connections.map((row) => (
        <div
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
        >
          <div className="min-w-0">
            <p>@bot-{row.name}/client</p>
            <div className="text-muted-foreground text-xs">
              <code className="break-all">{row.path}</code> ·{" "}
              <span>{row.tasks ? "Messages and tasks" : "Messages only"}</span>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => {
              change({ id: row.id });
            }}
          >
            Revoke access
          </Button>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
};
