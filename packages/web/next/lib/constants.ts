import { config } from "./config";
import { isPlaywrightTestEnvironment as getIsPlaywrightTestEnvironment } from "@/lib/playwright-test-environment";

const isPlaywrightTestEnvironment = getIsPlaywrightTestEnvironment(process.env);

const { appPrefix } = config;
const FILE_STORAGE_PREFIX = `${appPrefix}/files/`;
export { appPrefix, FILE_STORAGE_PREFIX, isPlaywrightTestEnvironment };
