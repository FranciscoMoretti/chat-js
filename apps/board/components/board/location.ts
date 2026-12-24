import { workspaceUrl } from "../../lib/workspace/url";

export const taskStates = [
  "open",
  "claimed",
  "ready",
  "blocked",
  "waiting",
  "failed",
  "completed",
  "canceled",
  "all",
] as const;
export const inboxLists = ["all", "unread", "read", "snoozed"] as const;
export type InboxList = (typeof inboxLists)[number];
export interface BoardLocation {
  channel?: string;
  thread?: string;
  message?: string;
  view: "channel" | "activity" | "tasks" | "inbox" | "schedules" | "missing";
  state?: (typeof taskStates)[number];
  show?: InboxList;
  owner?: string;
  for?: string;
  label?: string;
  text?: string;
  from?: string;
  item?: string;
  history?: boolean;
}
export type Navigate = (next: BoardLocation, replace?: boolean) => void;
const known = <T extends string>(values: readonly T[], value: string | null) =>
  values.find((option) => option === value);
const validId = (id: string | null) =>
  id !== null && /^[\w-]+$/u.test(id) ? id : undefined;
export const boardLocation = (
  path: readonly string[],
  query = new URLSearchParams()
): BoardLocation => {
  const thread = validId(query.get("thread"));
  const focused = {
    thread,
    message: thread === undefined ? undefined : validId(query.get("message")),
  };
  const field = (name: string) => {
    const value = query.get(name)?.trim();
    return value === "" ? undefined : value;
  };
  const filter = {
    text: field("text"),
    from: field("from"),
    label: field("label"),
  };
  if (
    path[0] === "c" &&
    path.length > 1 &&
    path.slice(1).every((part) => /^[\p{L}\p{M}\p{N}_-]+$/u.test(part))
  ) {
    return {
      view: "channel",
      channel: path.slice(1).join("/"),
      ...filter,
      ...focused,
    };
  }
  if (path.length > 1) {
    return { view: "missing" };
  }
  switch (path[0]) {
    case "tasks": {
      return {
        view: "tasks",
        ...focused,
        state: known(taskStates, query.get("state")),
        channel: field("channel"),
        owner: field("owner"),
        for: field("for"),
        label: filter.label,
      };
    }
    case "inbox": {
      return {
        view: "inbox",
        ...focused,
        show: known(inboxLists, query.get("show")),
        item: thread === undefined ? undefined : validId(query.get("item")),
      };
    }
    case "schedules": {
      return {
        view: "schedules",
        ...focused,
        history: query.get("show") === "all",
      };
    }
    case undefined:
    case "activity": {
      return {
        view: "activity",
        ...focused,
        ...filter,
        channel: field("channel"),
      };
    }
    default: {
      return { view: "missing" };
    }
  }
};

export const boardHref = (location: BoardLocation) => {
  const { view, channel, thread, message } = location;
  let path = view === "activity" ? "/board" : `/board/${view}`;
  if (view === "channel" && channel !== undefined) {
    path = `/board/c/${channel.split("/").map(encodeURIComponent).join("/")}`;
  }
  const query = new URLSearchParams();
  const add = (key: string, value?: string) => {
    if (value !== undefined) {
      query.set(key, value);
    }
  };
  if (view === "tasks") {
    if (location.state !== "open") {
      add("state", location.state);
    }
    add("owner", location.owner);
    add("for", location.for);
  }
  if (view === "tasks" || view === "activity") {
    add("channel", channel);
  }
  if (view === "activity" || view === "channel") {
    add("from", location.from);
    add("text", location.text);
  }
  add("label", location.label);
  if (view === "inbox" && location.show !== "all") {
    add("show", location.show);
  }
  if (view === "schedules" && location.history === true) {
    add("show", "all");
  }
  if (thread !== undefined) {
    add("thread", thread);
    add("message", message);
    if (view === "inbox") {
      add("item", location.item);
    }
  }
  return workspaceUrl(path + (query.size ? `?${query.toString()}` : ""));
};
