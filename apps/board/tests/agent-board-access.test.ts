import { expect, test } from "bun:test";
import { board } from "@vercel/board";
import { runVb } from "../integrations/factory/agent/lib/vb-tool";

const files = () => {
  throw new Error("Unexpected sandbox access");
};

test("the worker's Board CLI cannot edit or delete another profile's messages", async () => {
  const handle = board({ url: "http://127.0.0.1:1" });
  const results = await Promise.all([
    runVb(handle, ["edit", "42", "replacement"], files, "42"),
    runVb(handle, ["--json", "delete", "42"], files, "42", ["reply"]),
  ]);
  for (const result of results) {
    expect(result.ok).toBe(false);
    expect(result.text).toContain("isn't available here");
  }
});
