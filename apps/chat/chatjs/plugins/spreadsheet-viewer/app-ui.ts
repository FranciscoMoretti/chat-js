"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { SpreadsheetViewerAction } from "./viewer-action";

export default definePlugin({
  id: "spreadsheet-viewer",
  slots: [slot(FileViewerActions, SpreadsheetViewerAction)],
});
