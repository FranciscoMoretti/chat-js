import { distribution } from "./distribution";
import { config } from "../../chat/lib/config";
import {
  ELECTRON_AUTH_CALLBACK_PATH,
  ELECTRON_AUTH_CLIENT_ID,
  ELECTRON_AUTH_COOKIE_PREFIX,
} from "../../chat/chatjs/integrations/chat/electron-protocol";
import { writeFile } from "node:fs/promises";

const identity = distribution(config, process.env);

const JSON_INDENTATION_SPACES = 2;
const FAILURE_EXIT_CODE = 1;

const brandingJson = JSON.stringify(
  {
    ...identity,
    auth: {
      callbackPath: ELECTRON_AUTH_CALLBACK_PATH,
      clientId: ELECTRON_AUTH_CLIENT_ID,
      cookiePrefix: ELECTRON_AUTH_COOKIE_PREFIX,
    },
  },
  null,
  JSON_INDENTATION_SPACES
);
const writeBranding = async (): Promise<void> => {
  try {
    await writeFile(
      new URL("../branding.json", import.meta.url),
      `${brandingJson}\n`
    );
    console.log("branding.json written:", identity.appName);
  } catch (error) {
    console.error(error);
    process.exitCode = FAILURE_EXIT_CODE;
  }
};
void writeBranding();
