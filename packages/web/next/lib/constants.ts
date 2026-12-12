import app from "@/app.config";
import { webConfigSchema } from "./web-config";
import { isPlaywrightTestEnvironment as getIsPlaywrightTestEnvironment } from "@/lib/playwright-test-environment";

const isPlaywrightTestEnvironment = getIsPlaywrightTestEnvironment(process.env);

const { appPrefix } = webConfigSchema.pick({ appPrefix: true }).parse(app);
const FILE_STORAGE_PREFIX = `${appPrefix}/files/`;
export { appPrefix, FILE_STORAGE_PREFIX, isPlaywrightTestEnvironment };
