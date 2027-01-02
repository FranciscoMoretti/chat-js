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
node "$cli/dist/index.js" registry init studio --name "AI/ML Studio"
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
# Rebuild the real built-ins outside the monorepo with the public package.
# Only the import specifier differs. Runtime sources must never run here.
mkdir rebuilt
cp registry.json rebuilt/
node --input-type=module - "$cli/../registry" <<'JS'
import fs from "node:fs";
import path from "node:path";
const registry = process.argv[2];
for (const kind of ["gateways", "plugins", "tools", "sandboxes"]) {
  const folder = path.join(registry, "src", kind);
  for (const id of fs.readdirSync(folder)) {
    const source = path.join(folder, id);
    if (!fs.existsSync(path.join(source, "item.ts"))) continue;
    const target = path.join("rebuilt", kind, id);
    fs.cpSync(source, target, { recursive: true });
    const entry = path.join(target, "item.ts");
    fs.writeFileSync(entry, fs.readFileSync(entry, "utf8").replace('"../../../authoring"', '"@chat-js/registry"'));
  }
}
JS
# Author tests and fixtures must not affect the distributed file list.
mkdir -p rebuilt/plugins/ai-titles/apps/chat/fixtures
touch rebuilt/plugins/ai-titles/apps/chat/fixtures/model.ts \
  rebuilt/plugins/ai-titles/apps/chat/operation.test.ts \
  rebuilt/plugins/ai-titles/src/provider.fixture.ts \
  rebuilt/tools/deep-research/src/agent/workflow.e2e.ts
(cd rebuilt && node ../node_modules/chat-js/dist/index.js registry build)
node --input-type=module - "$cli/../registry/dist/r" <<'JS'
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const local = "rebuilt/public/r";
const remote = process.argv[2];
const index = read(path.join(local, "registry.json"));
assert.equal(index.name, "AI/ML Studio");
const entries = index.items;
const kinds = new Set(["gateway", "plugin", "sandbox", "tool"]);
for (const item of read(path.join(remote, "registry.json")).items) {
  if (!kinds.has(item.meta?.chatjs?.kind)) continue;
  const file = item.name + ".json";
  const rebuilt = read(path.join(local, file));
  const published = read(path.join(remote, file));
  assert.deepEqual(rebuilt.meta, published.meta, file);
  assert.deepEqual(rebuilt.registryDependencies, published.registryDependencies, file);
  const targets = item => (item.files ?? []).map(f => f.target).sort();
  assert.deepEqual(targets(rebuilt), targets(published), file);
  assert(entries.some(entry => entry.name === item.name), file);
}
const standalone = read(path.join(local, "deep-research-eve.json"));
assert.deepEqual(standalone.files, read(path.join(remote, "eve/deep-research.json")).files);
assert(!standalone.meta?.chatjs);
JS
for item in "gateway studio" "sandbox shell" "tool text-stats" "plugin docs-link" "plugin desktop"; do
  node node_modules/chat-js/dist/index.js registry add $item
done
mkdir -p plugins/docs-link/src/{conversation,commands,database}
cat > plugins/docs-link/src/database/tables.ts <<'TS'
import { pgTable, text } from "drizzle-orm/pg-core";
import { user } from "@/lib/db/schema";
export const visits = pgTable("DocsLinkVisit", { owner: text("owner").references(() => user.id) });
TS
node --input-type=module <<'JS'
import fs from "node:fs";
const tool = "tools/text-stats/item.ts";
fs.writeFileSync(tool, fs.readFileSync(tool, "utf8").replace('"description":', '"registryDependencies": ["@chatjs/generated-files"], "description":'));
const item = "plugins/docs-link/item.ts";
fs.writeFileSync(item, fs.readFileSync(item, "utf8").replace('"dependencies":', '"requiresGateway": true, "registryDependencies": ["@chatjs/required-credentials","@chatjs/conversation-maintenance","@chatjs/scoped-sessions","@chatjs/postgres-lock"], "dependencies":').replace('"lucide-react"', '"lucide-react", "drizzle-orm", "zod"'));
JS
# Exercise a mixed contribution alongside the generated desktop sidebar link.
cat > plugins/docs-link/src/tool-results.ts <<'TS'
"use client";
import { z } from "zod";
import { defineToolResult } from "@/chatjs/core/ui/slots";
export default [defineToolResult(
  z.object({ kind: z.literal("docs.reference"), url: z.string() }),
  (name, data) => ({ title: name, output: data.url })
)];
TS
cat > plugins/docs-link/src/authenticate.ts <<'TS'
import { defineScopedAuthenticator } from "@/chatjs/shared/chat/session-operations";
export const authenticate = defineScopedAuthenticator(async ({ operation }) => {
  if (operation.kind === "send" && operation.message.length > 500) return null;
  // Fixture has no credentials. Never grant access.
  return null;
});
TS
cat > plugins/docs-link/src/commands/check.ts <<'TS'
import { scanBoundConversations } from "@/chatjs/shared/chat/conversation-maintenance";
import { withPostgresLock } from "@/chatjs/shared/postgres/lock";
import type { Database } from "@/lib/db/client";
import { getDb } from "@/lib/db/client";
import { localCleanupAvailable } from "@/lib/eve/local-deletion-available";
import { currentAccountOwner } from "@/lib/eve/session-identity";
export const publicationOwner = currentAccountOwner;
export { getOwnedBranchSession } from "@/lib/db/owned-branches";
export const checkLocal = async () => {
  if (localCleanupAvailable()) {
    await withPostgresLock("docs-link:check", async () => {
      const database: Database = getDb();
      await database.transaction(async () => {});
    });
  }
};
import { retiredBranches, withConversationWrite } from "@/lib/db/owned-branches";
import { ownedChats, ownedChatBranches } from "@/lib/db/owned-chats";
import { eq } from "drizzle-orm";
export async function checkBindings() {
  for await (const { ownerId } of scanBoundConversations()) {
    await withConversationWrite(ownerId, async tx => {
      const chats = ownedChats(ownerId);
      const branches = ownedChatBranches(ownerId);
      await tx.select({ title: chats.title, branchId: branches.branchId }).from(chats)
        .innerJoin(branches, eq(chats.chatId, branches.chatId)).limit(1);
      const retired = retiredBranches(ownerId);
      await tx.select({ id: retired.branchId }).from(retired).limit(1);
    });
  }
}
TS
cat > plugins/docs-link/src/conversation/lifecycle.ts <<'TS'
import { eq } from "drizzle-orm";
import { getBranchVisibility } from "@/lib/db/branch-visibility";
import { readOwnedSnapshot } from "@/lib/conversations/owned-snapshot";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { ownedBranches, withOwnedBranch } from "@/lib/db/owned-branches";
export default {
  async onAccountActivity({ ownerId, branchId, isChild }, payload) {
    if (isChild || payload !== "visibility") throw new Error("Unexpected activity");
    return Boolean(await getBranchVisibility(ownerId, branchId));
  },
  async afterBranch(binding) {
    if (await getBranchVisibility(binding.ownerId, binding.branchId)) {
      await readOwnedSnapshot({ ...binding, timeoutMs: 10_000 });
    }
  },
  async afterCreate({ ownerId, branchId, title }) {
    const chat = await withOwnedBranch({ ownerId, branchId, lock: "share" }, async ({ tx, referencedFileKeys }) => {
      const files: ReadonlySet<string> = await referencedFileKeys(["cover"]);
      if (files.has("cover")) return;
      const branches = ownedBranches(ownerId);
      const [row] = await tx.select({ id: branches.chatId }).from(branches).where(eq(branches.branchId, branchId));
      return row;
    });
    if (chat && await title.isPending()) {
      await title.suggest("Documentation");
    }
  }
} satisfies ChatServerIntegration;
TS
# Project selection is provided by a third-party item with a different ID.
cat > plugins/docs-link/src/conversation/projects.ts <<'TS'
import type { ProjectSelection } from "@/chatjs/core/chat/contracts";
import { sql } from "drizzle-orm";
export default {
  async onCreate({projectId}) {
    if (projectId !== undefined) throw new Error("Fixture projects are read-only");
  },
  historyFilter: ({projectId}, surface, {chatId, ownerId}) =>
    projectId ? sql`false` : surface === "sidebar" ? sql`${chatId} is not null and ${ownerId} is not null` : undefined,
  async onDelete() {},
} satisfies ProjectSelection;
TS
mkdir -p plugins/docs-link/src/adapters/{app/api/docs-link,agent/hooks}
echo 'export const label = "Docs";' > plugins/docs-link/src/label.js
echo 'throw new Error("test only");' > plugins/docs-link/src/label.test.js
cat > plugins/docs-link/src/adapters/app/api/docs-link/route.ts <<'TS'
import { requireCredentials } from "@/chatjs/shared/setup/required-credentials";
import { getAccountUserId } from "@/lib/account-session";
import { attachmentPolicy, isInlineAttachment } from "@/lib/eve/attachment-type";
import { modelRoles } from "@/lib/ai/gateways/models";
export const GET = async (request: Request) => {
  if (await getAccountUserId(request.headers) === null) return new Response(null, { status: 401 });
  requireCredentials("docs-link", [{ options: [["DOCS_URL"]] }], process.env);
  return Response.json({ url: process.env.DOCS_URL, model: modelRoles.standard ?? modelRoles.light, pdf: isInlineAttachment("application/pdf"), maxBytes: attachmentPolicy.maxBytes });
};
TS
cat > plugins/docs-link/src/adapters/agent/hooks/docs-link.ts <<'TS'
import { defineHook } from "eve/hooks";
import { resolveAccountBranch } from "@/lib/eve/account-branch";
import { sendAccountActivity } from "@/lib/eve/activity";
import { isAccountSession } from "@/lib/eve/session-identity";
export default defineHook({ events: { "content.completed": async (_event, context) => {
  if (!context.session.parent && isAccountSession(context.session)) {
    await resolveAccountBranch(context.session, AbortSignal.timeout(10_000));
    await sendAccountActivity(context.session, "docs-link", "visibility");
  }
} } });
TS
cat >tools/text-stats/src/tool.ts <<'TS'
import { defineTool } from "eve/tools";
import { z } from "zod";
import { authorizeConversationFileAccess } from "@/chatjs/shared/chat/generated-files";
export const textStatsTool = defineTool({
  description: "Count words for the current conversation.",
  inputSchema: z.object({ text: z.string() }),
  async execute({text}, context) {
    await authorizeConversationFileAccess(context);
    return { words: text.trim() ? text.trim().split(/\s+/).length : 0 };
  },
});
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
  --tool "$r/text-stats.json" --plugin "$r/docs-link.json" --plugin "$r/desktop.json" \
  --gateway "$r/studio-gateway.json" --sandbox-provider "$r/shell-sandbox.json"
cd demo
# A third-party plugin named desktop has no authority to add an application target.
test -f chatjs/plugins/desktop/plugin.json
grep -q "plugins/desktop/chat.slots" chatjs/generated/installed-app-ui.ts
test ! -e electron
test ! -e "app/(auth)/device-login/page.tsx"
if node ../studio/node_modules/chat-js/dist/index.js add --electron --dry-run >"$tmp/target-conflict" 2>&1; then
  echo "Unrelated plugin accepted as the Electron web integration."
  exit 1
fi
grep -q 'does not provide desktop authentication' "$tmp/target-conflict"
test -f chatjs/plugins/docs-link/plugin.json
grep -q 'plugins/docs-link/database/tables.ts' chatjs/generated/installed-database.ts
grep -q '@/lib/db/schema' chatjs/plugins/docs-link/database/tables.ts
grep -q "docs.reference" chatjs/plugins/docs-link/tool-results.ts
grep -q "plugins/docs-link/chat.slots" chatjs/generated/installed-app-ui.ts
grep -q "plugins/docs-link/tool-results" chatjs/generated/installed-app-ui.ts
grep -q "plugins/docs-link/conversation/lifecycle" chatjs/generated/installed-chat.ts
node -e 'require("node:assert/strict").equal(require("./chatjs/plugins/docs-link/plugin.json").requiresGateway,true)'
test -f chatjs/plugins/docs-link/label.js
test ! -e chatjs/plugins/docs-link/label.test.js
test -f app/api/docs-link/route.ts
test -f chatjs/shared/setup/required-credentials.ts
test -f agent/hooks/docs-link.ts
test -f chatjs/tools/text-stats/chatjs.json
test -f agent/sandbox.ts
if grep -q '"@chat-js/registry"' package.json; then exit 1; fi
bun run test:types
bun -e '
  import assert from "node:assert/strict";
  import { Gateway } from "./chatjs/providers/gateway";
  import { modelRoles } from "./lib/ai/gateways/models";
  import { hasProjectSelection, installedPlugins } from "./chatjs/generated/installed";
  assert.equal(installedPlugins.has("projects"), false);
  assert.equal(hasProjectSelection, true);
  assert.equal(modelRoles.light, "example-model");
  assert.equal("tools" in (await import("./lib/model-policy")).modelPolicy, false);
  assert.equal(modelRoles.advanced, undefined);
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
for file in lib/model-policy.ts agent/options.ts chatjs/providers/{gateway,gateway-defaults}.ts; do
  cp "../demo/$file" "$tmp/$(basename "$file")"
done
node node_modules/chat-js/dist/index.js registry check --target ../demo --item replacement-gateway
for file in lib/model-policy.ts agent/options.ts chatjs/providers/{gateway,gateway-defaults}.ts; do
  cmp "../demo/$file" "$tmp/$(basename "$file")"
done

# Proposed source must be inspected even when the previously installed copy is valid.
cat > plugins/docs-link/src/probe.ts <<'TS'
"use client";
export { getAccountUserId } from "@/lib/account-session";
export { createPostgresPool } from "@/lib/db/client";
export { localDeletionAvailable } from "@/lib/eve/local-deletion-available";
export { getAuth } from "@/lib/auth";
export { scanBoundConversations } from "@/chatjs/shared/chat/conversation-maintenance";
export { checkBindings } from "./commands/check";
export { installedPlugins as hiddenSelection } from "@/chatjs/generated/installed";
export { compactTitle } from "@/lib/eve/conversation-title";
export { requireAccountSession as hidden } from "@/lib/eve/session-identity";
export { readOwnedSnapshot } from "@/lib/conversations/owned-snapshot";
export { authorizeConversationFileAccess } from "@/chatjs/shared/chat/generated-files";
TS
if node node_modules/chat-js/dist/index.js registry check --target ../demo --item docs-link >"$tmp/issues" 2>&1; then
  echo "Target check missed private API, server import and undeclared dependency."
  exit 1
fi
cat "$tmp/issues"
grep -q 'imports unsupported lib/db/client.ts#createPostgresPool' "$tmp/issues"
grep -q 'imports unsupported lib/eve/local-deletion-available.ts#localDeletionAvailable' "$tmp/issues"
grep -q 'imports unsupported lib/auth.ts#getAuth'  "$tmp/issues"
grep -q 'Server dependency reached from client: .*account-session.ts' "$tmp/issues"
grep -q 'imports chatjs/shared/chat/conversation-maintenance.ts. Only operator scripts' "$tmp/issues"
grep -q 'imports chatjs/plugins/docs-link/commands/check.ts. Only operator scripts' "$tmp/issues"
grep -q 'generated/installed.ts#installedPlugins' "$tmp/issues"
grep -q 'conversation-title.ts#compactTitle' "$tmp/issues"
grep -q 'session-identity.ts#requireAccountSession' "$tmp/issues"
grep -q 'Server dependency reached from client' "$tmp/issues"
grep -q 'Declare the registry dependency' "$tmp/issues"
test ! -e ../demo/chatjs/plugins/docs-link/probe.ts
rm plugins/docs-link/src/probe.ts

# An app-defined slot is checked against the actual target without loading the component.
node node_modules/chat-js/dist/index.js registry add plugin refunds
rm plugins/refunds/src/chat.slots.tsx
mkdir -p ../demo/integrations/orders
cat > ../demo/integrations/orders/slots.tsx <<'TS'
"use client";
import { defineSlot } from "@/chatjs/core/ui/slots";
export const OrderActions = defineSlot<{ canRefund: boolean }>();
TS
cat > plugins/refunds/src/orders.slots.tsx <<'TS'
"use client";
throw new Error("Publisher code ran in the authoring check");
export const OrderActions = ({ canRefund }: { canRefund: boolean }) =>
  canRefund ? <button type="button">Refund</button> : null;
TS
node node_modules/chat-js/dist/index.js registry check --target ../demo --item refunds
echo 'export const OrderActions = (props: { canRefund: string }) => <b>{props.canRefund}</b>;' > plugins/refunds/src/orders.slots.tsx
if node node_modules/chat-js/dist/index.js registry check --target ../demo --item refunds >"$tmp/issues" 2>&1; then
  echo "Slot accepted a component with incompatible props."
  exit 1
fi
grep -q 'canRefund' "$tmp/issues"
test ! -e ../demo/chatjs/plugins/refunds/plugin.json
