import { fs } from "files-sdk/fs";
import path from "node:path";

// Only the server operator controls the mount. Never accept paths in presets.
export const createStorageAdapter = (_options?: object) => {
  const root = process.env.CHATJS_FILES_DIR?.trim() ?? "";
  return fs({ root: path.resolve(root || ".chatjs-files") });
};
