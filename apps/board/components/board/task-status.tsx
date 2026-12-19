import type { TaskView } from "@vercel/board";
import {
  Circle,
  CircleDot,
  CirclePause,
  CircleCheck,
  CircleX,
  CircleSlash,
  CircleDashed,
} from "@/components/app-icons";
import { cn } from "@/lib/utils";

const taskStatuses = {
  claimed: { Icon: CircleDot, color: "text-amber-500" },
  ready: { Icon: Circle, color: "text-muted-foreground" },
  blocked: { Icon: CirclePause, color: "text-orange-500" },
  waiting: { Icon: CircleDashed, color: "text-muted-foreground" },
  failed: { Icon: CircleX, color: "text-destructive" },
  completed: {
    Icon: CircleCheck,
    color: "text-indigo-500 dark:text-indigo-400",
  },
  canceled: { Icon: CircleSlash, color: "text-muted-foreground" },
} satisfies Record<TaskView["state"], unknown>;

export const TaskStatus = ({ state }: { state: TaskView["state"] }) => {
  const { Icon, color } = taskStatuses[state];
  return <Icon aria-hidden="true" className={cn("size-4 shrink-0", color)} />;
};
