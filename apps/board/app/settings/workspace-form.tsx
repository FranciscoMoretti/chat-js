"use client";

import { workspaceCapabilities } from "@/lib/workspace/policy";

import { useState, useTransition } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkspaceSettings } from "@/lib/workspace/settings";
import { BoardNotificationControls } from "@/integrations/board/slots";

const settingsSchema = z.object({
  profile: z.object({
    userId: z.string(),
    name: z.string(),
    email: z.string(),
    notifications: z.object({
      mentions: z.boolean(),
      replies: z.boolean(),
      tasks: z.boolean(),
    }),
  }),
  workspaceId: z.string(),
  role: z.enum(["owner", "member"]),
  invitations: z.array(
    z.object({
      email: z.string(),
      status: z.enum(["member", "pending", "granted", "cleanup"]),
    })
  ),
});

const topics = [
  ["mentions", "Mentions"],
  ["replies", "Thread replies"],
  ["tasks", "Task assignments"],
] as const;

const Members = ({
  workspaceId,
  invitations,
  pending,
  save,
}: {
  workspaceId: string;
  invitations: WorkspaceSettings["invitations"];
  pending: boolean;
  save: (change: { action: "invite" | "revoke"; email: string }) => void;
}) => {
  const [copyLink, setCopyLink] = useState<string>();
  const [confirm, setConfirm] = useState<string>();
  return (
    <section id="members" className="space-y-4 border-t pt-6">
      <div className="space-y-1">
        <h2 className="font-semibold">Members</h2>
        <p className="text-muted-foreground text-sm">
          Share the link yourself. Board won’t send an email. Teammates must
          sign in with the invited address to access all channels.
          {workspaceCapabilities(workspaceId).personal &&
            " New invitations expire in 48 hours."}
        </p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const email = new FormData(form).get("email");
          if (typeof email !== "string") {
            return;
          }
          save({ action: "invite", email });
          form.reset();
        }}
      >
        <Input
          required
          name="email"
          type="email"
          aria-label="Member email"
          placeholder="teammate@example.com"
          maxLength={254}
        />
        <Button type="submit" disabled={pending}>
          Grant access
        </Button>
      </form>
      <Button
        variant="outline"
        onClick={() => {
          const link = new URL(
            `/board?workspace=${workspaceId}`,
            window.location.origin
          ).href;
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(link);
              toast.success("Workspace link copied");
            } catch {
              setCopyLink(link);
            }
          };
          void copy();
        }}
      >
        Copy workspace link
      </Button>
      {copyLink !== undefined && (
        <Input
          readOnly
          value={copyLink}
          aria-label="Workspace link"
          onFocus={(event) => {
            event.target.select();
          }}
        />
      )}
      <ul className="divide-y">
        {invitations.map(({ email, status }) => (
          <li
            key={email}
            className="flex flex-wrap items-center gap-2 py-2 text-sm"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate">{email}</div>
              <span className="text-muted-foreground text-xs">
                {
                  {
                    member: "Member",
                    pending: "Invitation pending",
                    granted: "Access granted",
                    cleanup:
                      "Access removed. Scheduled messages still need cancellation.",
                  }[status]
                }
              </span>
            </div>
            {confirm === email ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setConfirm(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={pending}
                  onClick={() => {
                    save({ action: "revoke", email });
                    setConfirm(undefined);
                  }}
                >
                  Confirm removal
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setConfirm(email);
                }}
              >
                {status === "cleanup" ? "Retry removal" : "Remove"}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export const WorkspaceForm = ({ initial }: { initial: WorkspaceSettings }) => {
  const showNotifications = BoardNotificationControls.useHasContent();
  const [settings, setSettings] = useState(initial);
  const [pending, start] = useTransition();
  const { profile, role, invitations } = settings;
  const save = (change: object) => {
    start(async () => {
      try {
        const response = await fetch(
          `/api/workspace?workspace=${settings.workspaceId}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(change),
          }
        );
        if (!response.ok) {
          const detail = z
            .object({ error: z.string() })
            .safeParse(await response.json());
          toast.error(
            detail.success
              ? detail.data.error
              : "Could not save settings. Check the details and your access."
          );
          return;
        }
        const updated = settingsSchema.parse(await response.json());
        setSettings(updated);
        toast.success("Settings saved");
      } catch {
        toast.error("Could not reach Board. Try again.");
      }
    });
  };
  return (
    <>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          save({
            action: "profile",
            name: data.get("name"),
            notifications: showNotifications
              ? Object.fromEntries(topics.map(([key]) => [key, data.has(key)]))
              : undefined,
          });
        }}
      >
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Profile</h2>
            <span className="text-muted-foreground min-w-0 truncate text-sm">
              {profile.email} · {role}
            </span>
          </div>
          <label className="grid gap-2 text-sm">
            Display name
            <Input
              name="name"
              required
              maxLength={80}
              defaultValue={profile.name}
            />
          </label>
        </section>
        {showNotifications && (
          <fieldset className="space-y-4 border-t pt-6">
            <h2 className="font-semibold">Notifications</h2>
            <BoardNotificationControls userId={profile.userId} />
            <div className="flex flex-wrap gap-4">
              {topics.map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={key}
                    defaultChecked={profile.notifications[key]}
                    className="accent-primary size-4"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Button type="submit" disabled={pending}>
          Save changes
        </Button>
      </form>
      {role === "owner" && (
        <Members
          workspaceId={settings.workspaceId}
          invitations={invitations}
          pending={pending}
          save={save}
        />
      )}
    </>
  );
};
