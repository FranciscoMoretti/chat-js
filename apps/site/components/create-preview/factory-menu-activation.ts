import { useContext } from "react";
import { PreviewUiLibraryContext } from "./preview-ui-library";

export const useBoardMenuActivation = () =>
  useContext(PreviewUiLibraryContext) === "ui-sdk" ? "onSelect" : "onClick";
