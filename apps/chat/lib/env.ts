import { clientEnvSchema, serverEnvSchema } from "./env-schema";

import { createEnv } from "@t3-oss/env-nextjs";

export const env = createEnv({
  client: clientEnvSchema,
  experimental__runtimeEnv: {
    NEXT_PUBLIC_REACT_QUERY_DEVTOOLS:
      process.env.NEXT_PUBLIC_REACT_QUERY_DEVTOOLS,
    NEXT_PUBLIC_REACT_SCAN: process.env.NEXT_PUBLIC_REACT_SCAN,
  },
  server: serverEnvSchema,
});
