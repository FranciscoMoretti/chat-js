import { expect, test } from "bun:test";
import { renderBoardApplication } from "./board-application";

test("the default Board selection matches the reference project", async () => {
  const reference = await Bun.file(
    new URL("../../../../apps/board/app.config.ts", import.meta.url)
  ).text();
  expect(reference).toContain(
    renderBoardApplication({ kind: "board", backend: "managed" }, false)
  );
});
