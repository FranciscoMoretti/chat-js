import type { ChannelView, MessageView } from "@vercel/board";
import type { BoardClient } from "./client";

export interface BoardSearchProps {
  readonly queryRoot: readonly string[];
  readonly channels: readonly Pick<ChannelView, "path">[];
  readonly selected?: string;
  readonly loadThreads: BoardClient["threads"];
  readonly onClose: () => void;
  readonly onSelect: (message: Pick<MessageView, "id" | "channel">) => void;
}
