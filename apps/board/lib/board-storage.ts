import nodePath from "node:path";
import { Files } from "files-sdk";
import { createStorageAdapter } from "../chatjs/providers/storage.ts";
import {
  storageId,
  storageOptions,
} from "../chatjs/providers/storage-options.ts";
import { createBoardStorage } from "../hosting/storage.ts";
import { application } from "../app.config.ts";
import { isLocalBoard, selfHostedBoard } from "./local-board.ts";

export const boardStorage = createBoardStorage({
  provider: storageId,
  diskDirectory: selfHostedBoard
    ? nodePath.resolve((process.env.CHATJS_FILES_DIR ?? "") || ".chatjs-files")
    : undefined,
  storageOptions: storageOptions ?? {},
  createFiles: (options) =>
    new Files({ adapter: createStorageAdapter(options), retries: 2 }),
});

// Match the SDK's upload ticket requirements without sending storage options to clients.
export const directUploads =
  !isLocalBoard() &&
  (application.boardBackend === "managed" ||
    (typeof boardStorage.uploadUrl === "function" &&
      typeof boardStorage.head === "function"));
