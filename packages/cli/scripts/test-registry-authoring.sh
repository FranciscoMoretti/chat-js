#!/usr/bin/env bash
# Exercise both published surfaces without workspace resolution, provider credentials or live model calls.
set -euo pipefail
cli="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d /tmp/chat-js-authors-XXXXXX)"
trap 'kill "${pid:-}" 2>/dev/null || true; rm -rf "$tmp"' EXIT
if [ "${CHATJS_SCAFFOLD_PREPARED:-0}" != 1 ]; then
  bun run --cwd "$cli/../registry" build
  bun run --cwd "$cli" build
fi
for package in "$cli" "$cli/../registry"; do
  (cd "$package" && bun pm pack --ignore-scripts --destination "$tmp" >/dev/null)
done
bun "$cli/test/serve-registry.ts" "$tmp/address" &
pid=$!
cd "$tmp"
node "$cli/dist/index.js" registry init studio
cd studio
# Replace unpublished versions with the two tarballs under test.
node --input-type=module <<'JS'
import fs from "node:fs";
const pkg = JSON.parse(fs.readFileSync("package.json"));
for (const file of fs.readdirSync("..").filter(name => name.endsWith(".tgz"))) {
  pkg.devDependencies[file.includes("registry") ? "@chat-js/registry" : "chat-js"] = "file:../" + file;
}
fs.writeFileSync("package.json", JSON.stringify(pkg));
JS
bun install --ignore-scripts
for item in "gateway studio" "sandbox shell" "tool text-stats" "plugin docs-link"; do
  node node_modules/chat-js/dist/index.js registry add $item
done
mkdir -p plugins/docs-link/src/adapters/{app/api/docs-link,agent/hooks}
echo 'export const label = "Docs";' > plugins/docs-link/src/label.js
echo 'throw new Error("test only");' > plugins/docs-link/src/label.test.js
cat > plugins/docs-link/src/adapters/app/api/docs-link/route.ts <<'TS'
export const GET = () => Response.json({ url: "https://chatjs.dev/docs" });
TS
cat > plugins/docs-link/src/adapters/agent/hooks/docs-link.ts <<'TS'
import { defineHook } from "eve/hooks";
export default defineHook({ events: { "content.completed": () => {} } });
TS
mkdir gateways/studio/src/gateway
cat >gateways/studio/src/gateway/models.ts <<'TS'
import type { AiGatewayModel } from "@/chatjs/core/gateway/models";
export function mapModel(raw: Record<string, unknown>, model: AiGatewayModel) {
  return raw.endpoint === "/v1/chat/completions" ? { ...model, context_window: 8192 } : null;
}
TS
bun run check
bun run build
export CHATJS_REGISTRY_URL="$(cat "$tmp/address")"
export npm_config_user_agent="bun/$(bun --version)"
cd ..
r="$tmp/studio/public/r"
node studio/node_modules/chat-js/dist/index.js create demo --yes --no-electron --no-attachments --no-mcp --no-projects \
  --tool "$r/text-stats.json" --plugin "$r/docs-link.json" \
  --gateway "$r/studio-gateway.json" --sandbox-provider "$r/shell-sandbox.json"
cd demo
test -f chatjs/plugins/docs-link/plugin.json
test -f chatjs/plugins/docs-link/label.js
test ! -e chatjs/plugins/docs-link/label.test.js
test -f app/api/docs-link/route.ts
test -f agent/hooks/docs-link.ts
test -f chatjs/tools/text-stats/chatjs.json
test -f agent/sandbox.ts
if grep -q '"@chat-js/registry"' package.json; then exit 1; fi
bun run test:types
bun -e '
  import assert from "node:assert/strict";
  import { Gateway } from "./chatjs/providers/gateway";
  const adapter = new Gateway({
    env: { STUDIO_API_KEY: "fixture" },
    fetch: async (url, init) => {
      assert.equal(url, "https://api.example.com/v1/models");
      assert.equal(init.headers.Authorization, "Bearer fixture");
      return Response.json({data: [
        { id: "skip", endpoint: "/v1/embeddings" },
        { id: "example-model", endpoint: "/v1/chat/completions" },
      ]});
    }
  });
  const models = await adapter.fetchModels();
  assert.deepEqual(models.map(m => [m.id, m.context_window]), [["example-model", 8192]]);
  assert.equal(adapter.createLanguageModel(models[0].id).modelId, "example-model");
  await assert.rejects(new Gateway({env: {}}).fetchModels(), /STUDIO_API_KEY/);
'

# Type-check each published shape against a real consumer with its packages installed.
cd "$tmp/studio"
for name in docs-link text-stats studio-gateway shell-sandbox; do
  node node_modules/chat-js/dist/index.js registry check --target ../demo --item "$name"
done

# A replacement must type-check against its own defaults without changing the app.
node node_modules/chat-js/dist/index.js registry add gateway replacement
for file in agent.config.ts chatjs/providers/{gateway,gateway-defaults}.ts; do
  cp "../demo/$file" "$tmp/$(basename "$file")"
done
node node_modules/chat-js/dist/index.js registry check --target ../demo --item replacement-gateway
for file in agent.config.ts chatjs/providers/{gateway,gateway-defaults}.ts; do
  cmp "../demo/$file" "$tmp/$(basename "$file")"
done
