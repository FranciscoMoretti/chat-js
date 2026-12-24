import { expect, test } from "bun:test";
import { accessPolicy } from "../lib/app-access";

const verified = (email: string) => ({ email, emailVerified: true });
test("restricted apps require a verified exact match, including for contractor exceptions", () => {
  const { allows, errors } = accessPolicy(true, {
    AUTH_ALLOWED_DOMAINS: " Acme.com, partner.example ",
    AUTH_ALLOWED_EMAILS: " tom@contractor.example,blocked@acme.com",
    AUTH_BLOCKED_EMAILS: "blocked@acme.com",
  });
  expect(errors).toEqual([]);
  expect(allows(verified("Fran@ACME.com"))).toBe(true);
  expect(allows(verified("tom@contractor.example"))).toBe(true);
  expect(
    allows({ ...verified("tom@contractor.example"), emailVerified: false })
  ).toBe(false);
  for (const address of [
    "blocked@acme.com",
    "test@sub.acme.com",
    "test@notacme.com",
    "test@acme.com.evil",
    "test@contractor.example",
  ]) {
    expect(allows(verified(address))).toBe(false);
  }
});
test("empty or malformed policies fail closed only when restrictions are enabled", () => {
  for (const env of [
    {},
    { AUTH_ALLOWED_DOMAINS: "*.acme.com" },
    { AUTH_ALLOWED_DOMAINS: "acme.com", AUTH_BLOCKED_EMAILS: "oops" },
  ]) {
    expect(accessPolicy(true, env).errors.length).toBeGreaterThan(0);
    expect(accessPolicy(true, env).allows(verified("f@acme.com"))).toBe(false);
    expect(accessPolicy(false, env).allows(verified("f@acme.com"))).toBe(true);
  }
});
