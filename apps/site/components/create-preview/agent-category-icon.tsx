import {
  Activity,
  Cpu,
  BookOpen,
  BrainCircuit,
  Layers,
  FileText,
  Blocks,
  SlidersHorizontal,
  MessagesSquare,
  Plug,
  Puzzle,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

const categoryIcons: Readonly<Record<string, LucideIcon>> = {
  presets: SlidersHorizontal,
  model: BrainCircuit,
  integration: Blocks,
  instructions: FileText,
  tool: Wrench,
  sandbox: Cpu,
  connection: Plug,
  channel: MessagesSquare,
  skill: BookOpen,
  extension: Puzzle,
  memory: BrainCircuit,
  instrumentation: Activity,
};

export const AgentCategoryIcon = ({
  category,
  className = "size-4 shrink-0",
}: {
  readonly category: string;
  readonly className?: string;
}) => {
  const Icon = Object.hasOwn(categoryIcons, category)
    ? categoryIcons[category]
    : Layers;
  return <Icon className={className} aria-hidden="true" />;
};
