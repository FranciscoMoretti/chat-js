import "vitest/browser";

declare module "vitest/browser" {
  interface BrowserCommands {
    galleryImage: (key: string, base64: string) => Promise<void>;
  }
}
