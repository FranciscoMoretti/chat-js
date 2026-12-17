import { expect, test } from "bun:test";
import { makeBoardClient } from "../components/factory-board/board-client";

test("only Board stores with signed upload tickets can exceed the inline limit", () => {
  const inline = makeBoardClient({ directUploads: false });
  const signed = makeBoardClient({ directUploads: true });
  expect(inline.fileLimit).toBe(4 * 1024 * 1024);
  expect(signed.fileLimit).toBe(100 * 1024 * 1024);
  const file = new File([new Uint8Array(inline.fileLimit + 1)], "large.txt");
  expect(inline.upload(file)).rejects.toThrow("up to 4 MB");
});
