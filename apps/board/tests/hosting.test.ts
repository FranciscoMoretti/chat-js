import { describe, expect, test } from "bun:test";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import { installationSelectionSchema } from "../../../packages/registry/installation";
import { boardApplication } from "../application.mts";
import { boardMembership } from "../integrations/factory/lib/board-membership";

const verified = (email: string) => ({ email, emailVerified: true });

describe("Factory Board membership", () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    FACTORY_OWNER_EMAIL: "owner@example.com",
    FACTORY_MEMBER_EMAILS: " member@example.com, invited@example.com ",
  };

  test("requires an invitation or ownership and a verified email", () => {
    expect(boardMembership(verified("OWNER@example.com"), env)).toBe("owner");
    expect(boardMembership(verified("member@example.com"), env)).toBe("member");
    expect(boardMembership(verified("outsider@example.com"), env)).toBeNull();
    expect(
      boardMembership({ email: "owner@example.com", emailVerified: false }, env)
    ).toBeNull();
  });

  test("limits the dev login to unconfigured local development", () => {
    expect(
      boardMembership(verified("dev@localhost"), { NODE_ENV: "development" })
    ).toBe("owner");
    expect(
      boardMembership(verified("dev@localhost"), { NODE_ENV: "production" })
    ).toBeNull();
    expect(
      boardMembership(verified("dev@localhost"), {
        ...env,
        NODE_ENV: "development",
      })
    ).toBeNull();
  });
});

test("a portable Board preset keeps its hosting choice and requires Postgres", () => {
  const app = {
    kind: "board",
    backend: "postgres",
  } as const;
  const input = {
    app,
    hosting: { target: "self-hosted" },
    plugins: [],
    tools: [],
  } as const;
  expect(
    decodeAppPreset(encodeAppPreset({ ...input, plugins: [], tools: [] }))
      .hosting
  ).toEqual(input.hosting);
  expect(
    installationSelectionSchema.safeParse({
      ...input,
      app: { ...app, backend: "managed" },
    }).success
  ).toBe(false);
  expect(boardApplication.selection.parse({ kind: "board" })).toEqual({
    kind: "board",
    backend: "managed",
  });
});
