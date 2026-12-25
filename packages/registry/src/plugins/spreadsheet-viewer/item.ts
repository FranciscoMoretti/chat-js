import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Spreadsheet viewer",
  description:
    "Preview CSV, TSV and XLSX files in a read-only grid, with worksheet selection.",
  dependencies: [
    "read-excel-file@9.3.17",
    "lucide-react",
    "papaparse",
    "@types/papaparse",
  ],
  registryDependencies: [
    "@chatjs/viewer-action",
    "@chatjs/artifact-download",
    "@chatjs/spreadsheet-grid",
  ],
  boardPreview: "spreadsheet",
  uiBase: "base",
  requiresCapabilities: ["file-viewer-actions"],
});
