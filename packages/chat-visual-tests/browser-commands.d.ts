import "vitest/browser";

declare module "vitest/browser" {
  interface BrowserCommands {
    appIcon: () => Promise<void>;
    galleryImage: (key: string, base64: string) => Promise<void>;
  }
}
