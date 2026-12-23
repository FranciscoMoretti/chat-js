import { describe, expect, test } from "bun:test";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import { installationSelectionSchema } from "../../../packages/registry/installation";
import { application } from "../application.mts";
import { boardMembership } from "../lib/workspace/policy";

const verified = (email: string) => ({ email, emailVerified: true });

describe("Board membership", () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    BOARD_OWNER_EMAIL: "owner@example.com",
    BOARD_MEMBER_EMAILS: " member@example.com, invited@example.com ",
  };

  test("requires an invitation or ownership and a verified email", () => {
    expect(boardMembership(verified("OWNER@example.com"), env)).toBe("owner");
    expect(boardMembership(verified("member@example.com"), env)).toBe("member");
    expect(boardMembership(verified("outsider@example.com"), env)).toBeNull();
    expect(
      boardMembership({ email: "owner@example.com", emailVerified: false }, env)
    ).toBeNull();
  });

  test("live decisions require verification, override seeds and preserve the owner", () => {
    expect(
      boardMembership(verified("member@example.com"), env, false)
    ).toBeNull();
    expect(boardMembership(verified("owner@example.com"), env, false)).toBe(
      "owner"
    );
    expect(boardMembership(verified("invitation@example.com"), env, true)).toBe(
      "member"
    );
    expect(
      boardMembership(
        { email: "invitation@example.com", emailVerified: false },
        env,
        true
      )
    ).toBeNull();
  });

  test("does not grant the dev login deployment-wide access by default", () => {
    expect(
      boardMembership(verified("dev@localhost"), { NODE_ENV: "development" })
    ).toBeNull();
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
  expect(application.selection.parse({ kind: "board" })).toEqual({
    kind: "board",
    backend: "managed",
  });
});
