import { expect, test } from "bun:test";
import { demoProfiles, maya } from "./demo-profiles";
import { memberName } from "./member";

test("seed labels are scoped to the current workspace and never override a member", () => {
  const actor = `workspace+${maya}`;
  expect(memberName([], actor, demoProfiles)).toBe("Maya · Demo");
  expect(memberName([], actor, undefined)).toBe("Former member");
  expect(memberName([], "workspace+other-demo", demoProfiles)).toBe(
    "Former member"
  );
  expect(
    memberName(
      [{ actor, handle: "maya", name: "Maya Chen", kind: "person" }],
      actor,
      demoProfiles
    )
  ).toBe("Maya Chen");
});
