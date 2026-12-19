import { expect, test } from "bun:test";
import { readBoardJson } from "../lib/workspace/body";

const request = (body: string) =>
  new Request("https://example.org/api/workspace", {
    method: "POST",
    body,
  });

test("Board JSON validates UTF-8 bytes before parsing, regardless of advertised size", async () => {
  const message = JSON.stringify({ text: "😀" });
  const { length } = new TextEncoder().encode(message);
  expect(await readBoardJson(request(message), length)).toEqual({ text: "😀" });
  const body = request(message);
  body.headers.set("content-length", "1");
  expect(await readBoardJson(body, length - 1)).toMatchObject({ status: 413 });
  expect(await readBoardJson(request("{"))).toBeNull();
  expect(await readBoardJson(request(" ".repeat(4097)))).toMatchObject({
    status: 413,
  });
});
