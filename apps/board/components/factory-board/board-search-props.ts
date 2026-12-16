import type { ChannelView, MessageView } from "@vercel/board";
import type { FactoryBoardClient } from "./board-client";

export interface BoardSearchProps {
  readonly queryRoot: readonly string[];
  readonly channels: readonly Pick<ChannelView, "path">[];
  readonly selected?: string;
  readonly loadThreads: FactoryBoardClient["threads"];
  readonly onClose: () => void;
  readonly onSelect: (message: Pick<MessageView, "id" | "channel">) => void;
}
