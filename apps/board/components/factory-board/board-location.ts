export interface BoardLocation {
  channel?: string;
  thread?: string;
  view: "channel" | "activity" | "tasks";
}

export const boardLocation = (
  path: readonly string[],
  thread?: string
): BoardLocation => {
  if (path[0] === "tasks") {
    return { view: "tasks", thread };
  }
  if (path[0] === "c" && path.length > 1) {
    return { view: "channel", channel: path.slice(1).join("/"), thread };
  }
  return { view: "activity", thread };
};

export const boardHref = ({ channel, thread, view }: BoardLocation) => {
  let path = view === "tasks" ? "/board/tasks" : "/board";
  if (view === "channel" && channel !== undefined) {
    path = `/board/c/${channel.split("/").map(encodeURIComponent).join("/")}`;
  }
  return thread === undefined
    ? path
    : `${path}?thread=${encodeURIComponent(thread)}`;
};
