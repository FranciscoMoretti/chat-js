import { expect, test } from "bun:test";
import { buildConfigTs, renderModelPolicy } from "./config-builder";
import { renderAgentConfiguration } from "./agent-configuration";

test("fresh web projects inherit model and upload defaults without copying a provider catalog", () => {
  for (const product of ["chat", "board"] as const) {
    const app = buildConfigTs({
      product,
      appName: "Orbit",
      appPrefix: "orbit",
      auth: { github: true, google: false, vercel: false },
    });
    expect(app).toContain('"Orbit"');
    expect(app).not.toMatch(
      /gateway|appUrl|applications?|attachments|authentication|parallelResponses/u
    );
    const { source } = renderAgentConfiguration({}, true);
    expect(source).toContain("gatewayModelDefaults.defaultModel");
    expect(renderModelPolicy()).not.toMatch(
      /gateway|providerOrder|workflows|disabledModels/u
    );
  }
});
test("auth overrides preserve disabled GitHub and enabled Google", () => {
  const app = buildConfigTs({
    product: "chat",
    appName: "Orbit",
    appPrefix: "orbit",
    auth: { github: false, google: true, vercel: false },
  });
  expect(app).toContain('"github": false');
  expect(app).toContain('"google": true');
  expect(app).not.toContain("vercel");
});
