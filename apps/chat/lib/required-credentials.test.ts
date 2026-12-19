import {
  MissingCredentialsError,
  requireCredentials,
} from "@/chatjs/integrations/setup/required-credentials";

import { assert, expect, test } from "vitest";

test("reports missing groups explicitly without exposing supplied secrets", () => {
  try {
    requireCredentials(
      "custom-service",
      [
        { options: [["PUBLIC_KEY", "SECRET_KEY"], ["TOKEN"]] },
        { options: [["HOST"]] },
      ],
      { HOST: "configured", NODE_ENV: "test", PUBLIC_KEY: "private-value" }
    );
    throw new Error("Expected missing credentials");
  } catch (error) {
    expect(error).toBeInstanceOf(MissingCredentialsError);
    if (!(error instanceof MissingCredentialsError)) {
      throw error;
    }
    expect(error.code).toBe("CHATJS_MISSING_CREDENTIALS");
    expect(error.integration).toBe("custom-service");
    expect(error.requirements).toHaveLength(1);
    expect(error.message).toContain("PUBLIC_KEY + SECRET_KEY or TOKEN");
    expect(error.message).not.toContain("private-value");
  }
});

test("supports alternative credentials, combined groups, and Vercel runtime auth", () => {
  expect(() => {
    requireCredentials(
      "plugin",
      [
        { options: [["A", "B"], ["TOKEN"]] },
        {
          allOf: [
            { options: [["CREDENTIAL_C"]] },
            { options: [["CREDENTIAL_D"]] },
          ],
          options: [],
        },
        { options: [["VERCEL_TOKEN"]], runtimeAuth: "vercel-oidc" },
      ],
      {
        CREDENTIAL_C: "set",
        CREDENTIAL_D: "set",
        NODE_ENV: "test",
        TOKEN: "set",
        VERCEL: "1",
      }
    );
  }).not.toThrow();
  expect(() => {
    requireCredentials("plugin", [], { NODE_ENV: "test" });
  }).not.toThrow();
  expect(() => {
    requireCredentials("plugin", [{ options: [["TOKEN"]] }], {
      NODE_ENV: "test",
      TOKEN: "",
    });
  }).toThrow(MissingCredentialsError);
});

test("reports only unsatisfied subgroups recursively, even without descriptions", () => {
  const requirements = [
    {
      allOf: [
        { options: [["SATISFIED_GROUP"]] },
        {
          allOf: [
            { options: [["NESTED_SATISFIED"]] },
            { options: [["VERCEL_TOKEN"]], runtimeAuth: "vercel-oidc" },
            { allOf: [{ options: [["MISSING_KEY"]] }], options: [] },
            {
              options: [["ALTERNATIVE_A"], ["ALTERNATIVE_B", "ALTERNATIVE_C"]],
            },
          ],
          options: [],
        },
      ],
      options: [],
    },
  ];
  const env = {
    NESTED_SATISFIED: "nested-secret",
    NODE_ENV: "test",
    SATISFIED_GROUP: "supplied-secret",
    VERCEL: "1",
  };
  let failure: MissingCredentialsError | undefined;
  try {
    requireCredentials("grouped-feature", requirements, {
      ...env,
      NODE_ENV: "test",
    });
  } catch (error) {
    if (!(error instanceof MissingCredentialsError)) {
      throw error;
    }
    failure = error;
  }
  assert.isDefined(failure);
  expect(failure.requirements).toEqual([
    {
      allOf: [
        {
          allOf: [
            { allOf: [{ options: [["MISSING_KEY"]] }], options: [] },
            {
              options: [["ALTERNATIVE_A"], ["ALTERNATIVE_B", "ALTERNATIVE_C"]],
            },
          ],
          options: [],
        },
      ],
      options: [],
    },
  ]);
  expect(failure.message).toContain("MISSING_KEY");
  expect(failure.message).toContain(
    "ALTERNATIVE_A or ALTERNATIVE_B + ALTERNATIVE_C"
  );
  expect(failure.message).not.toMatch(
    /SATISFIED|VERCEL_TOKEN|supplied-secret|nested-secret/u
  );
  expect(JSON.stringify(failure.requirements)).not.toMatch(
    /supplied-secret|nested-secret/u
  );
  expect(requirements[0].allOf).toHaveLength(2);
  expect(() => {
    requireCredentials("grouped-feature", requirements, {
      ...env,
      ALTERNATIVE_A: "token",
      MISSING_KEY: "key",
      NODE_ENV: "test",
    });
  }).not.toThrow();
});
