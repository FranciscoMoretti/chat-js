import { previewPrimitive } from "./preview-ui-library";
import { SearchCommand as BaseSearchCommand } from "./ui/base/search-command";
import { SearchCommand as SdkSearchCommand } from "./ui/ui-sdk/search-command";
import { SearchSurface as BaseSearchSurface } from "./ui/base/search-surface";
import { SearchSurface as RadixSearchSurface } from "./ui/radix/search-surface";
import { SearchSurface as SdkSearchSurface } from "./ui/ui-sdk/search-surface";

export const SearchCommand = previewPrimitive(
  BaseSearchCommand,
  BaseSearchCommand,
  SdkSearchCommand
);
export const SearchSurface = previewPrimitive(
  BaseSearchSurface,
  RadixSearchSurface,
  SdkSearchSurface
);
