import { databaseEnvOptions } from "./connection";
import { playwrightDefault } from "../playwright-test-environment";
import { z } from "zod";

const MIN_NONEMPTY_ENV_VALUE_LENGTH = 1;

export const databaseEnvSchema = z.object({
  ...databaseEnvOptions,
  DATABASE_URL: z
    .preprocess(
      (value) =>
        playwrightDefault(
          value,
          "postgres://postgres:postgres@127.0.0.1:5432/playwright"
        ),
      z.string().min(MIN_NONEMPTY_ENV_VALUE_LENGTH)
    )
    .describe("Postgres connection string"),
});
