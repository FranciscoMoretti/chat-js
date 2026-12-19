import { definePluginItem } from "../define-item";
import registryPackage from "../../../package.json" with { type: "json" };

export const spreadsheetViewerItem = definePluginItem(
  {
    name: "spreadsheet-viewer",
    boardPreview: "spreadsheet",
    title: "Spreadsheet viewer",
    description:
      "Preview CSV, TSV and XLSX files in a read-only grid, with worksheet selection.",
    dependencies: [
      `read-excel-file@${registryPackage.devDependencies["read-excel-file"]}`,
      "lucide-react",
      "papaparse",
      "@types/papaparse",
    ],
    registryDependencies: [
      "@chatjs/viewer-action",
      "@chatjs/artifact-download",
      "@chatjs/spreadsheet-grid",
    ],
  },
  {
    uiBase: "base",
    requiresCapabilities: ["file-viewer-actions"],
  }
);
