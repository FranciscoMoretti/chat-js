import { fileBatch } from "./attachment-uploads/src/file-batch";
import { expect, mock, test } from "bun:test";

const COMPRESSED_IMAGE_TEXT = "png";
const BYTES_PER_MEBIBYTE = 1_048_576;

const compression = mock<
  (
    file: Readonly<File>,
    options: Readonly<{ maxWidthOrHeight: number }>
  ) => Promise<Blob>
>().mockResolvedValue(new Blob([COMPRESSED_IMAGE_TEXT], { type: "image/png" }));
await mock.module("browser-image-compression", () => ({
  default: compression,
}));
const { processFilesForUpload } =
  await import("./attachment-uploads/apps/chat/upload-prep");

const options = {
  acceptedTypes: { "application/pdf": [".pdf"], "image/png": [".png"] },
  maxBytes: 10,
  maxDimension: 2048,
};
test("upload preparation respects configured accepted types and size limits", async () => {
  const pdf = new File(["pdf"], "document.pdf", { type: "application/pdf" });
  const oversized = new File(["oversized document"], "large.pdf", {
    type: "application/pdf",
  });
  const svg = new File(["svg"], "image.svg", { type: "image/svg+xml" });
  const jpg = new File(["jpg"], "photo.jpg", { type: "image/jpeg" });
  const prepared = await processFilesForUpload(
    [pdf, oversized, svg, jpg],
    options
  );
  expect(prepared.files).toEqual([pdf]);
  expect(prepared.stillOversized).toEqual([oversized]);
  expect(prepared.unsupportedFiles).toEqual([svg, jpg]);
});
test("small accepted images preserve exact bytes without browser compression", async () => {
  const image = new File(["png"], "photo.png", { type: "image/png" });
  const prepared = await processFilesForUpload([image], options);
  expect(prepared.files).toEqual([image]);
});
test("compresses large accepted images with configured limits", async () => {
  const image = new File(["oversized image data"], "photo.original", {
    type: "image/png",
  });
  const prepared = await processFilesForUpload([image], options);
  const [compressedFile] = prepared.files;
  const [compressionCall = []] = compression.mock.calls;
  const [, compressionOptions] = compressionCall;
  expect(compressedFile?.name).toBe("photo.png");
  expect(compressedFile?.size).toBe(COMPRESSED_IMAGE_TEXT.length);
  expect(compressionOptions).toMatchObject({
    maxSizeMB: options.maxBytes / BYTES_PER_MEBIBYTE,
    maxWidthOrHeight: options.maxDimension,
  });
});
test("preserves MIME getter order during image compression", async () => {
  const image = new File(["oversized image data"], "photo.original", {
    type: "image/png",
  });
  const mimeTypes = [
    "image/png",
    "image/png",
    "image/png",
    "image/png",
    "image/jpeg",
  ];
  Object.defineProperty(image, "type", {
    get: () => mimeTypes.shift() ?? "image/png",
  });

  const prepared = await processFilesForUpload([image], options);

  expect(mimeTypes).toEqual([]);
  expect(prepared.files.map((file: Readonly<File>) => file.name)).toEqual([
    "photo.jpg",
  ]);
});
test("retains failed oversized originals", async () => {
  const image = new File(["oversized image data"], "photo.original", {
    type: "image/png",
  });
  compression.mockRejectedValueOnce(new Error("Compression failed"));
  const failed = await processFilesForUpload([image], options);
  expect(failed.stillOversized).toEqual([image]);
  expect(failed.files).toEqual([]);
});
test("preparation preserves mixed PDF and compressed-image input order", async () => {
  const pdf = new File(["pdf"], "first.pdf", { type: "application/pdf" });
  const image = new File(["oversized image data"], "second.original", {
    type: "image/png",
  });
  const prepared = await processFilesForUpload([pdf, image], options);
  expect(prepared.files.map((file: Readonly<File>) => file.name)).toEqual([
    "first.pdf",
    "second.png",
  ]);
});

test("Board batch limits reject empty and oversized files without replacing accepted File identities", () => {
  const empty = new File([], "empty");
  const valid = new File(["1234"], "sample.txt", { type: "text/plain" });
  const large = new File(["12345"], "sample.zip");
  const next = new File(["12"], "sample.pdf");
  const batch = fileBatch([empty, valid, large, next], 4, 1);
  expect(batch.rejected).toEqual([empty, large]);
  expect(batch.files).toHaveLength(1);
  expect(batch.files[0]).toBe(valid);
  expect(batch.overflow).toBe(true);
  expect(fileBatch([valid], 4, 0).files).toEqual([]);
});

test("workspace uploads retain filenames, bytes and limits with missing or unsafe browser types", async () => {
  const input = [
    new File(["# hello"], "Notes.MD"),
    new File(["a,b"], "sales.csv", { type: "text/csv" }),
    new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" }),
    new File(["too large for this test"], "big.zip"),
  ];
  const result = await processFilesForUpload(input, {
    ...options,
    allowWorkspaceFiles: true,
  });
  expect(result.files.map((file) => [file.name, file.type])).toEqual([
    ["Notes.MD", "text/markdown"],
    ["sales.csv", "application/octet-stream"],
    ["icon.svg", "application/octet-stream"],
  ]);
  expect(
    await Promise.all(result.files.map(async (file) => await file.text()))
  ).toEqual(["# hello", "a,b", "<svg/>"]);
  expect(result.stillOversized).toEqual([input[3]]);
});
