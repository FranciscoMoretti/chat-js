import { describe, expect, it } from "bun:test";

import { GATEWAYS } from "#cli/types";
import type { Gateway } from "#cli/types";

import { buildConfigTs } from "./config-builder";

const buildConfigFor = (gateway: Gateway) =>
  buildConfigTs({
    product: "chat",
    appName: "Contract Test",
    appPrefix: "contract-test",
    appUrl: "http://localhost:3000",
    auth: {
      github: true,
      google: true,
      vercel: true,
    },
    gateway,
  });

describe("scaffold contracts", () => {
  it("keeps conversation-only controls out of the Board configuration", () => {
    const { app } = buildConfigTs({
      product: "board",
      appName: "Orbit",
      appPrefix: "orbit",
      appUrl: "http://localhost:3229",
      auth: { github: true, google: false, vercel: false },
      gateway: "vercel",
    });
    expect(app).toContain('appName: "Orbit"');
    expect(app).toContain('appDescription: "Board powered by ChatJS"');
    expect(app).toContain("github: true");
    expect(app).not.toContain("attachments:");
    expect(app).not.toContain("parallelResponses");
  });

  it("builds valid configs without tool presence switches for every gateway", () => {
    for (const gateway of GATEWAYS) {
      const { agent: output, app } = buildConfigFor(gateway);
      expect(app).not.toContain("gateway:");
      expect(output).not.toContain("appName:");
      expect(output).toContain(`gateway: ${JSON.stringify(gateway)}`);
      for (const removed of ["documents", "urlRetrieval", "webSearch"]) {
        expect(output).not.toContain(`${removed}: {`);
      }
      expect(output).not.toMatch(/"(?:openai\/)?gpt-4/u);
      expect(output).not.toContain("maxSearchQueries:");
      expect(output).not.toContain("followupSuggestions");
      expect(app).not.toContain("parallelResponses");
    }

    const openaiCompatible = buildConfigFor("openai-compatible").agent;
    expect(openaiCompatible).not.toContain('default: "gpt-image-1"');
    expect(openaiCompatible).not.toMatch(/video:\s*\{[^}]*enabled:/mu);

    const litellm = buildConfigFor("litellm").agent;
    expect(litellm).toContain('chat: "openai/gpt-5.4-mini"');
    expect(litellm).not.toMatch(/image:\s*\{[^}]*enabled:/mu);
    expect(litellm).not.toMatch(/video:\s*\{[^}]*enabled:/mu);
  });
});
