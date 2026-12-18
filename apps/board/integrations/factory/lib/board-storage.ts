import path from "node:path";
import { Files } from "files-sdk";
import { createStorageAdapter } from "../../../chatjs/providers/storage.ts";
import {
  storageId,
  storageOptions,
} from "../../../chatjs/providers/storage-options.ts";
import { createBoardStorage } from "../hosting/storage.ts";
import { selfHostedBoard } from "./local-board.ts";

export const boardStorage = createBoardStorage({
  provider: storageId,
  diskDirectory: selfHostedBoard
    ? path.resolve((process.env.CHATJS_FILES_DIR ?? "") || ".chatjs-files")
    : undefined,
  storageOptions: storageOptions ?? {},
  createFiles: (options) =>
    new Files({ adapter: createStorageAdapter(options), retries: 2 }),
});
