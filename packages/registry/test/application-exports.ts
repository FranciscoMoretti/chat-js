import {
  applicationContracts,
  databaseContracts,
  boardContracts,
  toolContracts,
} from "../src/ownership-policy";

// Compile the documented symbols against the empty starter that provides them.
export const applicationExportProbe = (app: "board" | "chat") =>
  Object.entries(
    app === "board"
      ? { ...boardContracts, ...databaseContracts(app) }
      : { ...applicationContracts, ...toolContracts, ...databaseContracts(app) }
  )
    .map(
      ([file, names], index) =>
        `export type { ${names.map((name) => `${name} as Checked${index}_${name}`).join(", ")} } from "@/${file.replace(/\.tsx?$/u, "")}";`
    )
    .join("\n");
