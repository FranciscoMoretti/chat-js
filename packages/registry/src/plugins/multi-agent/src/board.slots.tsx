"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  agentChange,
  agentModelChoices,
  savedAgent,
  workspaceUrl,
} from "@/integrations/board/agents";
import type {
  AgentChange,
  BoardAgentRequest,
  SavedAgent,
} from "@/integrations/board/agents";
import { z } from "zod";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandItem,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, Bot, ListTodo, Plus } from "lucide-react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
} from "@/components/ui/sidebar";
import type { ComponentProps } from "react";
import type {
  BoardAgentSettings as SettingsSlot,
  BoardSidebarAgents as SidebarAgentsSlot,
} from "@/integrations/board/slots";
import { toast } from "sonner";

const requestAgents: BoardAgentRequest = async (resource, init) =>
  await fetch(workspaceUrl(`/api/workspace/agents${resource}`), init);

const ModelField = ({
  model,
  form,
  request,
}: {
  model?: string | null;
  form: string;
  request: BoardAgentRequest;
}) => {
  const [selection, setSelection] = useState(model ?? "");
  const [choices, setChoices] = useState<z.infer<typeof agentModelChoices>>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const response = await request("/models", { signal: controller.signal });
      if (!response.ok) {
        throw new Error("Model catalog unavailable.");
      }
      setChoices(agentModelChoices.parse(await response.json()));
    };
    if (open && choices === undefined && !failed) {
      void load().catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      });
    }
    return () => {
      controller.abort();
    };
  }, [open, choices, failed, request]);
  const select = (id: string) => {
    setSelection(id);
    setOpen(false);
  };
  const selected = choices?.find((choice) => choice.id === selection);
  const label = selected
    ? `${selected.name}${selected.reasoning ? " (reasoning)" : ""}`
    : selection || "Board default";
  return (
    <div className="grid gap-1.5 text-sm font-medium">
      <span id="agent-model-label">Model</span>
      <input form={form} type="hidden" name="model" value={selection} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={
            <Button
              type="button"
              variant="outline"
              aria-labelledby="agent-model-label agent-model-value"
              className="w-full justify-between"
            />
          }
        >
          <span id="agent-model-value" className="truncate">
            {label}
          </span>
          <ChevronsUpDown className="size-4 opacity-50" />
        </DialogTrigger>
        <DialogContent className="gap-0 p-0 sm:max-w-md">
          <DialogHeader className="p-4">
            <DialogTitle>Select model</DialogTitle>
            <DialogDescription>
              Choose a model from your configured gateway.
            </DialogDescription>
          </DialogHeader>
          <Command className="rounded-none">
            <CommandInput placeholder="Search models..." />
            <CommandList>
              <CommandEmpty>No matching models.</CommandEmpty>
              <CommandItem
                value="Board default"
                onSelect={() => {
                  select("");
                }}
              >
                <span className="flex-1">Board default</span>
                {selection === "" && <Check className="size-4" />}
              </CommandItem>
              {choices?.map((choice) => (
                <CommandItem
                  key={choice.id}
                  value={choice.id}
                  keywords={[
                    choice.name,
                    choice.provider,
                    ...(choice.reasoning ? ["reasoning"] : []),
                  ]}
                  onSelect={() => {
                    select(choice.id);
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {choice.name}
                      {choice.reasoning && " (reasoning)"}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {choice.id}
                    </span>
                  </span>
                  {selection === choice.id && <Check className="size-4" />}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
          {choices === undefined && (
            <div className="text-muted-foreground p-3 text-sm">
              {failed ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setFailed(false);
                  }}
                >
                  Retry loading models
                </Button>
              ) : (
                "Loading models…"
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <span className="text-muted-foreground text-xs font-normal">
        Use the Board default or select a model for this agent.
      </span>
    </div>
  );
};

type Audiences = ComponentProps<typeof SettingsSlot>["audiences"];

const AgentEditor = ({
  audiences,
  agent,
  request,
  save,
  pending,
  cancel,
}: {
  audiences: Audiences;
  agent?: SavedAgent;
  request: BoardAgentRequest;
  save: (fields: AgentChange) => void;
  pending: boolean;
  cancel: () => void;
}) => {
  const form = useId();
  return (
    <div className="grid gap-3 rounded-xl border p-4">
      <form
        id={form}
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const change = agentChange.safeParse({
            name: data.get("name"),
            instructions: data.get("instructions"),
            model: data.get("model"),
            paused: data.has("paused"),
            sharedWith: data.getAll("audience"),
            ...(agent && {
              existing: { id: agent.id, revision: agent.revision },
            }),
          });
          if (!change.success) {
            toast.error("Check the agent name, model and instructions.");
            return;
          }
          save(change.data);
        }}
      >
        <label className="grid gap-1.5 text-sm font-medium">
          Name
          <Input
            name="name"
            required
            maxLength={80}
            defaultValue={agent?.name}
            placeholder="Researcher"
          />
        </label>
      </form>
      <ModelField model={agent?.model} form={form} request={request} />
      <label className="grid gap-1.5 text-sm font-medium">
        Instructions
        <Textarea
          form={form}
          name="instructions"
          rows={5}
          maxLength={8000}
          defaultValue={agent?.instructions ?? ""}
          placeholder="How should the agent help in your private conversations?"
        />
      </label>
      <p className="text-muted-foreground text-xs">
        Only your own direct messages use these instructions.
      </p>
      <fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Share agent</legend>
        <p className="text-muted-foreground text-xs">
          Private by default. Choose who can talk to this agent. Your
          conversations, files, tools and instructions stay private.
        </p>
        {(["workspace", "person"] as const).map((kind) => {
          const choices = audiences.filter((item) => item.kind === kind);
          return choices.length ? (
            <div key={kind} className="grid gap-1.5">
              <p className="text-muted-foreground text-xs font-medium">
                {kind === "workspace"
                  ? "Workspace members"
                  : "Direct messages only"}
              </p>
              {choices.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="accent-primary"
                    form={form}
                    name="audience"
                    value={item.id}
                    defaultChecked={agent?.sharedWith.includes(item.id)}
                  />
                  {item.name}
                </label>
              ))}
            </div>
          ) : null;
        })}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input
          form={form}
          type="checkbox"
          name="paused"
          className="accent-primary"
          defaultChecked={agent?.paused}
        />
        Pause agent
      </label>
      <p className="text-muted-foreground text-xs">
        Clear and reassign ready tasks after resuming a paused agent.
      </p>
      <div className="flex gap-2">
        <Button form={form} type="submit" disabled={pending}>
          {agent ? "Save agent" : "Create agent"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={cancel}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
};

const AgentsForm = ({
  audiences,
  initial,
  request,
}: {
  audiences: Audiences;
  initial: readonly SavedAgent[];
  request: BoardAgentRequest;
}) => {
  const [agents, setAgents] = useState([...initial]);
  const [editing, setEditing] = useState<string>();
  const [pending, start] = useTransition();
  const save = (fields: AgentChange) => {
    start(async () => {
      try {
        const response = await request("", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(fields),
        });
        if (response.status === 409) {
          toast.error(
            "This agent changed. Reload the settings before editing again."
          );
          return;
        }
        if (!response.ok) {
          const problem = z
            .object({ error: z.string() })
            .safeParse(await response.json().catch(() => null));
          toast.error(
            problem.success
              ? problem.data.error
              : "Could not save the agent. Check your access and settings."
          );
          return;
        }
        const updated = savedAgent.parse(await response.json());
        setAgents((previous) =>
          previous.some((agent) => agent.id === updated.id)
            ? previous.map((agent) =>
                agent.id === updated.id ? updated : agent
              )
            : [...previous, updated]
        );
        setEditing(undefined);
      } catch {
        toast.error("Could not reach Board. Try again.");
      }
    });
  };
  const remove = (agent: SavedAgent) => {
    start(async () => {
      try {
        const response = await request("", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: agent.id, revision: agent.revision }),
        });
        if (!response.ok) {
          toast.error(
            "Could not delete the agent. Reload settings and try again."
          );
          return;
        }
        setAgents((previous) =>
          previous.filter((item) => item.id !== agent.id)
        );
        setEditing(undefined);
      } catch {
        toast.error("Could not reach Board. Try again.");
      }
    });
  };
  return (
    <section id="agents" className="space-y-4 border-t pt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Agents</h2>
        <Button
          variant="outline"
          size="sm"
          disabled={editing !== undefined}
          onClick={() => {
            setEditing("new");
          }}
        >
          New agent
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">
        Choose who can message each agent. Share with the team to enable
        mentions and assigned tasks.
      </p>
      <ul className="divide-y">
        {agents.map((agent) => (
          <li
            key={agent.id}
            className="flex items-center justify-between gap-3 py-3 text-sm"
          >
            <div className="min-w-0">
              <div className="truncate font-medium">{agent.name}</div>
              <div className="text-muted-foreground truncate text-xs">
                @{agent.handle} · {agent.model ?? "Board default"}
                {agent.paused && " · Paused"}
                {agent.sharedWith.length ? " · Shared" : " · Private"}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={editing !== undefined}
              onClick={() => {
                setEditing(agent.id);
              }}
              aria-label={`Edit ${agent.name}`}
            >
              Edit
            </Button>
          </li>
        ))}
      </ul>
      {editing !== undefined && (
        <>
          <AgentEditor
            audiences={audiences}
            key={editing}
            request={request}
            agent={agents.find((agent) => agent.id === editing)}
            save={save}
            pending={pending}
            cancel={() => {
              setEditing(undefined);
            }}
          />
          {editing !== "new" && (
            <Dialog>
              <DialogTrigger
                render={<Button variant="outline" disabled={pending} />}
              >
                Delete agent
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete agent?</DialogTitle>
                  <DialogDescription>
                    The agent will stop receiving work. Existing messages and
                    tasks stay on Board.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    Cancel
                  </DialogClose>
                  <DialogClose
                    render={
                      <Button
                        variant="destructive"
                        disabled={pending}
                        onClick={() => {
                          const agent = agents.find(
                            (item) => item.id === editing
                          );
                          if (agent) {
                            remove(agent);
                          }
                        }}
                      />
                    }
                  >
                    Delete agent
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
    </section>
  );
};

export const BoardAgentSettings = ({
  audiences,
  initial,
  available,
  request = requestAgents,
}: {
  audiences: Audiences;
  initial: readonly SavedAgent[];
  available: boolean;
  request?: BoardAgentRequest;
}) =>
  available ? (
    <AgentsForm audiences={audiences} initial={initial} request={request} />
  ) : (
    <section className="space-y-2 rounded-xl border p-4 text-sm" id="agents">
      <h2 className="font-semibold">Agents</h2>
      <p className="text-muted-foreground">
        Named agents require the team workspace on managed Vercel Board,
        self-hosted PostgreSQL or a local development Board.
      </p>
    </section>
  );

export const BoardSidebarAgents = ({
  agents,
  active,
  onOpen,
  onTasks,
  onManage,
  manageHref,
}: ComponentProps<typeof SidebarAgentsSlot>) => (
  <SidebarGroup>
    <fieldset aria-label="Agents" className="min-w-0">
      <div className="flex items-center justify-between">
        <SidebarGroupLabel>Agents</SidebarGroupLabel>
        {onManage ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Manage agents"
            onClick={onManage}
          >
            <Plus />
          </Button>
        ) : (
          manageHref !== undefined && (
            <Button
              variant="ghost"
              size="icon-sm"
              render={<a href={manageHref} aria-label="Manage agents" />}
            >
              <Plus />
            </Button>
          )
        )}
      </div>
      <SidebarMenu>
        {agents
          .filter(
            (agent) =>
              (agent.available === true || agent.direct !== undefined) &&
              agent.kind === "agent"
          )
          .map((agent) => (
            <SidebarMenuItem key={agent.actor}>
              <SidebarMenuButton
                isActive={agent.direct !== undefined && active === agent.direct}
                onClick={() => {
                  if (agent.direct === undefined) {
                    onTasks(agent);
                  } else {
                    onOpen(agent);
                  }
                }}
                title={
                  agent.direct === undefined
                    ? `View tasks for ${agent.name}`
                    : `Message ${agent.name}`
                }
              >
                <Bot />
                <span className="truncate">{agent.name}</span>
              </SidebarMenuButton>
              {agent.available === true && agent.direct !== undefined && (
                <SidebarMenuAction
                  showOnHover
                  aria-label={`View tasks for ${agent.name}`}
                  onClick={() => {
                    onTasks(agent);
                  }}
                >
                  <ListTodo />
                </SidebarMenuAction>
              )}
            </SidebarMenuItem>
          ))}
      </SidebarMenu>
    </fieldset>
  </SidebarGroup>
);
