import { builtInGateways } from "./catalog";

export const GATEWAY_MODEL_DEFAULTS = Object.fromEntries(
  builtInGateways.map(({ meta: { chatjs } }) => [chatjs.id, chatjs.defaults])
);
