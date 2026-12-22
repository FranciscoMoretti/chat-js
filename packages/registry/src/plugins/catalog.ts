import { slackDeliveryItem } from "./slack-delivery/manifest";
import { boardReactionsItem } from "./reactions/manifest";
import { boardDeviceNotificationsItem } from "./device-notifications/manifest";
import { streamdownMathItem } from "./streamdown-math/manifest";
import { streamdownMermaidItem } from "./streamdown-mermaid/manifest";
import { spreadsheetViewerItem } from "./spreadsheet-viewer/manifest";
import { videoViewerItem } from "./video-viewer/manifest";
import { imageGalleryItem } from "./image-gallery/manifest";
import { imageViewerItem } from "./image-viewer/manifest";
import { guestChatItem } from "./guest-chat/manifest";
import { desktopItem } from "./desktop/manifest";
import { creditsItem } from "./credits/manifest";
import { parallelResponsesItem } from "./parallel-responses/manifest";
import { modelPickerItem } from "./model-picker/manifest";
import { modelPreferencesItem } from "./model-preferences/manifest";
import { sharingItem } from "./sharing/manifest";
import { aiTitlesItem, boardTitlesItem } from "./ai-titles/manifest";
import { searchItem, boardSearchItem } from "./search/manifest";
import {
  followupSuggestionsItem,
  boardSuggestionsItem,
} from "./followup-suggestions/manifest";
import { feedbackItem, boardFeedbackItem } from "./feedback/manifest";
import { projectsItem } from "./projects/manifest";
import { mcpItem } from "./mcp/manifest";
import {
  boardAttachmentUploadsItem,
  attachmentUploadsItem,
} from "./attachment-uploads/manifest";

export const pluginItems = [
  imageViewerItem,
  imageGalleryItem,
  streamdownMathItem,
  streamdownMermaidItem,
  spreadsheetViewerItem,
  videoViewerItem,
  projectsItem,
  feedbackItem,
  boardFeedbackItem,
  followupSuggestionsItem,
  boardSuggestionsItem,
  searchItem,
  boardSearchItem,
  boardReactionsItem,
  slackDeliveryItem,
  boardDeviceNotificationsItem,
  desktopItem,
  creditsItem,
  guestChatItem,
  modelPreferencesItem,
  modelPickerItem,
  parallelResponsesItem,
  aiTitlesItem,
  boardTitlesItem,
  sharingItem,
  mcpItem,
  attachmentUploadsItem,
  boardAttachmentUploadsItem,
];
