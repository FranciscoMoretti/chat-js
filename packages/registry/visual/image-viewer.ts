import { slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { FileViewerActions as Viewer } from "../src/plugins/image-viewer/src/files.slots";

export const imageViewerClient = {
  id: "image-viewer",
  slots: [slot(FileViewerActions, Viewer)],
};
