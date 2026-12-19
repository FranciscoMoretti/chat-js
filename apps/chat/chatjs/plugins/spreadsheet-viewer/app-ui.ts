"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { SpreadsheetViewerAction } from "./viewer-action";

export const appUi = definePlugin({
  id: "spreadsheet-viewer",
  slots: [slot(FileViewerActions, SpreadsheetViewerAction)],
});
