#!/usr/bin/env bash
set -euo pipefail

# Release boundary: install from npm and the public registry, without local
# tarball overrides. This deliberately does not use the workspace CLI build.
cli_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ "$#" -ne 0 ] && [ "$#" -ne 2 ]; then
  echo "Usage: $0 [cli-version registry-version]" >&2
  exit 1
fi
cli_version="${1:-$(cd "$cli_root" && node -p 'require("./package.json").version')}"
registry_version="${2:-$(cd "$cli_root/../registry" && node -p 'require("./package.json").version')}"
fixture_root="$(mktemp -d /tmp/chatjs-published-XXXXXX)"
cleanup() {
  if [ "${CHATJS_KEEP_PUBLISHED_FIXTURE:-0}" = 1 ]; then
    echo "Preserved published installation: $fixture_root"
  else
    rm -rf "$fixture_root"
  fi
}
trap cleanup EXIT

# npm publication can finish before the versions are publicly readable.
for package in "@chat-js/registry@$registry_version" "chat-js@$cli_version"; do
  for attempt in {1..60}; do
    if npm pack "$package" --dry-run --json --prefer-online > "$fixture_root/lookup.json" 2> "$fixture_root/lookup.log"; then
      break
    fi
    if ! grep -Eq 'E404|ETARGET' "$fixture_root/lookup.log" || [ "$attempt" = 60 ]; then
      cat "$fixture_root/lookup.log" >&2
      exit 1
    fi
    sleep 10
  done
done

unset CHATJS_REGISTRY_URL CHATJS_EVE_REGISTRY_URL
# npm metadata, tarballs and the CLI's public registry CDN propagate separately.
curl --fail --silent --show-error --location --max-time 20 \
  --retry 60 --retry-delay 10 --retry-max-time 600 --retry-all-errors \
  "https://unpkg.com/@chat-js/registry@$registry_version/dist/r/memory-storage.json" \
  --output "$fixture_root/memory-storage.json"
app_preset="$(
  cd "$cli_root"
  REGISTRY_VERSION="$registry_version" bun -e '
import { encodeAppPreset } from "../registry/app-preset";
const base = `https://unpkg.com/@chat-js/registry@${process.env.REGISTRY_VERSION}/dist/r/`;
const tool = `${base}deep-research.json`;
process.stdout.write(encodeAppPreset({
  gateway: "vercel",
  hosting: { target: "self-hosted", database: "postgres" },
  plugins: [],
  tools: [tool],
  storage: { source: "memory", options: {} },
  registrySources: [{ url: `${base}registry.json`, selected: [tool] }],
}));
'
)"
cd "$fixture_root"
if ! bunx "chat-js@$cli_version" create app --yes \
  --app-preset "$app_preset" \
  -- --preset b27I2r8C --base base --no-rtl --pointer > create.log 2>&1; then
  cat create.log >&2
  exit 1
fi
cd app
bunx "chat-js@$cli_version" add --plugin feedback --yes
test -f chatjs/plugins/feedback/plugin.json
bunx "chat-js@$cli_version" remove --plugin feedback --yes
test ! -e chatjs/plugins/feedback/plugin.json
test -f chatjs/plugins/feedback/database/tables.ts
if ! bun run test:types > ../types.log 2>&1; then
  cat ../types.log >&2
  exit 1
fi
if ! bun run lint > ../lint.log 2>&1; then
  cat ../lint.log >&2
  exit 1
fi
REGISTRY_VERSION="$registry_version" node --input-type=module -e '
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
const manifest = JSON.parse(await readFile("package.json", "utf8"));
const eve = JSON.parse(await readFile(new URL(import.meta.resolve("eve/package.json")), "utf8"));
assert.equal(eve.name, "eve");
assert.equal(eve.version, manifest.dependencies.eve);
const components = JSON.parse(await readFile("components.json", "utf8"));
const recipe = JSON.parse(await readFile("chatjs/agent-recipe.json", "utf8"));
const registry = `https://unpkg.com/@chat-js/registry@${process.env.REGISTRY_VERSION}/dist/r/`;
assert.equal(manifest.chatjs.app, "chat");
assert.equal(recipe.selection.hosting.target, "self-hosted");
assert.deepEqual(recipe.selection.tools, [`${registry}deep-research.json`]);
assert.equal(recipe.selection.registrySources[0].url, `${registry}registry.json`);
assert.equal(manifest.dependencies["@chat-js/gateways"], undefined);
assert.equal(existsSync("node_modules/@chat-js/gateways"), false);
assert.equal(existsSync("chatjs/core/gateway/runtime.ts"), true);
assert.ok(components.registries["@chatjs"].includes(`@${process.env.REGISTRY_VERSION}/`));
assert.equal(existsSync("agent/tools/deepResearch.ts"), true);
// The external tool registers a workflow. Research Reports owns the optional UI.
assert.match(await readFile("chatjs/generated/installed-tools.ts", "utf8"), /"deepResearch"/);
assert.doesNotMatch(await readFile("chatjs/generated/installed-tool-ui.ts", "utf8"), /tool-deepResearch/);
assert.equal(existsSync("chatjs/plugins/research-reports/renderer.tsx"), false);
const sandbox = await import("eve/sandbox");
assert.equal(typeof sandbox.DefaultSandbox.environment, "function");
'
echo "Published chat-js@$cli_version: external Deep Research app preset, Feedback add/remove, typecheck, lint and native sandbox imports passed."

# Exercise the same self-hosted exports that Create sends to the public CLI.
cd "$fixture_root"
for kind in board none; do
  preset="$(
    cd "$cli_root"
    KIND="$kind" bun -e '
      import { encodeAppPreset } from "../registry/app-preset";
      import { selectApplication } from "../registry/project-configuration";
      import { startingInstallation } from "../../apps/site/components/create-model";
      import { applySetupPreset, setupPresets } from "../registry/setup-presets";
      const kind = process.env.KIND;
      const preset = setupPresets.find(p => p.target === "self-hosted" && p.workflows === "postgres");
      const { selection } = selectApplication(startingInstallation,kind);
      process.stdout.write(encodeAppPreset(applySetupPreset(selection,preset)));
    '
  )"
  if ! bunx "chat-js@$cli_version" create "$kind" --yes --app-preset "$preset" > "$kind.log" 2>&1; then
    cat "$kind.log" >&2
    exit 1
  fi
  test -f "$kind/HOSTING.md"
  if [ "$kind" = board ]; then
    (
      cd "$kind"
      test -f chatjs/plugins/search/board-search.tsx
      test -f chatjs/plugins/attachment-uploads/board.slots.tsx
      test ! -e agent/hooks/credentials.ts
      bunx "chat-js@$cli_version" remove search --yes
      test ! -e chatjs/plugins/search/board-search.tsx
      bunx "chat-js@$cli_version" add search --yes
      bunx "chat-js@$cli_version" sync
      test -f chatjs/plugins/search/board-search.tsx
      bun run test:types
    )
  else
    bun run --cwd "$kind" agent:info > agent-info.json
    node -e 'const info = require("./agent-info.json"); if (info.status !== "ready" || info.diagnostics.errors) process.exit(1)'
  fi
  KIND="$kind" node --input-type=module -e '
    import assert from "node:assert/strict";
    import { readFile } from "node:fs/promises";
    const kind = process.env.KIND;
    const { selection } = JSON.parse(await readFile(kind + "/chatjs/agent-recipe.json", "utf8"));
    assert.equal(selection.app.kind, kind);
    assert.equal(selection.hosting.target, "self-hosted");
    assert.equal(selection.hosting.database, "postgres");
    if (kind === "board") {
      assert.equal(selection.app.backend, "postgres");
      assert.equal(selection.storage.source, "@chatjs/fs-storage");
    } else {
      assert.equal(selection.hosting.workflows, "postgres");
      const pkg = JSON.parse(await readFile(kind + "/package.json", "utf8"));
      assert.ok(pkg.dependencies["@workflow/world-postgres"]);
    }
  '
done
echo "Published chat-js@$cli_version: Board and standalone self-hosted exports passed."

# Run the authoring quickstart against the published pair in a consumer project.
cd "$fixture_root"
bunx "chat-js@$cli_version" registry init studio --name "AI/ML Studio"
cd studio
bun install --ignore-scripts
REGISTRY_VERSION="$registry_version" node --input-type=module -e '
  import assert from "node:assert/strict";
  import { readFile } from "node:fs/promises";
  const { devDependencies } = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(devDependencies["@chat-js/registry"], process.env.REGISTRY_VERSION);
  const registry = await import("@chat-js/registry");
  for (const name of ["defineGatewayItem", "defineOpenAICompatibleGateway", "definePluginItem", "defineSandboxItem", "defineToolItem"]) {
    assert.equal(typeof registry[name], "function", name);
  }
'
bunx chat-js registry add gateway acme
bunx chat-js registry add tool text-stats
bunx chat-js registry add plugin docs-link
bunx chat-js registry add sandbox shell
bun run check
bun run build
node --input-type=module -e '
  import assert from "node:assert/strict";
  import { readFile } from "node:fs/promises";
  const index = JSON.parse(await readFile("public/r/registry.json", "utf8"));
  assert.equal(index.name, "AI/ML Studio");
  assert.ok(index.items.some(item => item.name === "acme-gateway"));
'
echo "Published chat-js@$cli_version: registry authoring examples passed."
