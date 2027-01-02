import { assertUiCompatibility } from "./ui-compatibility";
import { allPluginRegistrationTargets } from "./sync-plugins";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  hash,
  readReceipt,
  receiptFile,
  sourceBaselineFile,
  sourceHashes,
  recordInstalledSource,
} from "./source-receipt";

import { installResolvedItems } from "#cli/registry/resolved-items";

import { planEnvironment } from "./environment-example";

import { prepareDependencyUpdate } from "./installation-dependencies";
import { directoryFiles, optionalFile } from "./installation-files";

import type { planInstallation } from "./installation-plan";

import { preflight } from "./preflight";
import { toolRegistrationTargets } from "./sync-tools";

type Plan = Awaited<ReturnType<typeof planInstallation>>;
type ReadonlyNative<Value> = Value extends (
  ...args: readonly never[]
) => unknown
  ? Value
  : Value extends object
    ? { readonly [Key in keyof Value]: ReadonlyNative<Value[Key]> }
    : Value;
const REGISTRY_ROOT_PREFIX = "~/";
const NO_INFERRED_DESTINATIONS = 0;
const NO_REPLACEMENTS = 0;
const NO_RESTORATION_ERRORS = 0;
const sourceTargets = (plan: ReadonlyNative<Plan>): string[] => [
  ...new Set(
    plan.items.flatMap((item: ReadonlyNative<Plan["items"][number]>) =>
      (item.files ?? []).flatMap(
        (
          file: ReadonlyNative<
            NonNullable<Plan["items"][number]["files"]>[number]
          >
        ) => {
          if (file.target?.startsWith("~/") === true) {
            return [file.target.slice(REGISTRY_ROOT_PREFIX.length)];
          }
          return [];
        }
      )
    )
  ),
];

const updateCredentials = async (cwd: string, plan: ReadonlyNative<Plan>) => {
  const example = await planEnvironment(
    cwd,
    plan.targetPlugins,
    plan.targetTools
  );
  if (example !== null) {
    await writeFile(path.join(cwd, ".env.example"), example);
  }
};

const plannedSourceTargets = (plan: ReadonlyNative<Plan>) => {
  const targets = sourceTargets(plan);
  if (
    plan.selection.app?.kind === "board" &&
    plan.selection.app.connectAgent &&
    targets.some((target) => target.startsWith("agent/"))
  ) {
    throw new Error(
      "This installation writes agent files. Install them in the worker project or use Board’s own worker."
    );
  }
  return targets;
};

const hasProviderKind = (
  metadata: unknown,
  kind: "gateway" | "storage" | "sandbox"
): boolean =>
  typeof metadata === "object" &&
  metadata !== null &&
  "kind" in metadata &&
  metadata.kind === kind;

export const replacesSharedSource = (plan: ReadonlyNative<Plan>): boolean =>
  plan.items.some(
    (item: ReadonlyNative<Plan["items"][number]>): boolean =>
      hasProviderKind(item.meta?.chatjs, "gateway") ||
      hasProviderKind(item.meta?.chatjs, "storage") ||
      hasProviderKind(item.meta?.chatjs, "sandbox")
  );

const rollbackTargets = (extra: readonly string[] = []) => [
  "package.json",
  ".env.example",
  "chatjs/installed-dependencies.json",
  receiptFile,
  sourceBaselineFile,
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  ...toolRegistrationTargets,
  ...allPluginRegistrationTargets,
  ...extra,
];

const currentReceipt = async (
  cwd: string,
  reviewedReceipt?: Readonly<Record<string, string>>
) => {
  const receipt = await readReceipt(cwd);
  if (reviewedReceipt && !isDeepStrictEqual(receipt, reviewedReceipt)) {
    throw new Error(
      "Installed source changed since the upgrade preview. Review the release again."
    );
  }
  return receipt;
};

/**
 * Validate protection before mutation; stage retired exclusive sources until registration succeeds.
 * @param {string} cwd - Project whose installed source and receipts are protected.
 * @param {ReadonlyNative<Plan>} plan - Resolved items and exclusive provider replacements to install.
 * @param {{ readonly overwrite?: boolean; readonly fresh?: boolean; readonly reviewedReceipt?: Readonly<Record<string, string>>; readonly managedTargets?: readonly string[]; readonly rollbackTargets?: readonly string[]; readonly finalize?: () => Promise<void>; readonly commitTarget?: () => Promise<void>; }} options - Authorization and extra paths for protection and rollback.
 * @param {() => Promise<void>} register - Registration operation awaited before retired source is removed.
 */
const installPlan = async (
  cwd: string,
  plan: ReadonlyNative<Plan>,
  options: {
    readonly overwrite?: boolean;
    readonly fresh?: boolean;
    readonly reviewedReceipt?: Readonly<Record<string, string>>;
    readonly managedTargets?: readonly string[];
    readonly rollbackTargets?: readonly string[];
    readonly finalize?: () => Promise<void>;
    readonly commitTarget?: () => Promise<void>;
  },
  register: () => Promise<void>
): Promise<void> => {
  await assertUiCompatibility(cwd, [...plan.plugins, ...plan.expected]);
  const targets = [
    ...plannedSourceTargets(plan),
    ...(options.managedTargets ?? []),
  ];
  const retired = await Promise.all(
    plan.replacements.map(
      async ({ previous }): Promise<string[]> =>
        await directoryFiles(cwd, `chatjs/tools/${previous.id}`)
    )
  );
  const snapshotTargets = [
    ...new Set([...targets, ...rollbackTargets(options.rollbackTargets)]),
  ];
  const protectedTargets = [...snapshotTargets, ...retired.flat()];
  await preflight(cwd, protectedTargets);
  const receipt = await currentReceipt(cwd, options.reviewedReceipt);
  const existing = new Map(
    await Promise.all(
      snapshotTargets.map(
        async (target) =>
          [target, await optionalFile(path.join(cwd, target))] as const
      )
    )
  );
  // A replacement writes shared source. Unknown/native source requires explicit authorization.
  const protectedReplacement =
    replacesSharedSource(plan) || options.reviewedReceipt !== undefined;
  const overwrite =
    options.overwrite === true ||
    options.fresh === true ||
    protectedReplacement;
  // Native prerequisites use inferred destinations. Fresh creation owns the
  // entire new project; existing applications still need explicit targets for
  // protection and registration rollback.
  if (overwrite && options.fresh !== true) {
    const unprotected = plan.items.flatMap(
      (item: ReadonlyNative<Plan["items"][number]>) =>
        (item.files ?? [])
          .filter(
            (
              file: ReadonlyNative<
                NonNullable<Plan["items"][number]["files"]>[number]
              >
            ): boolean => file.target?.startsWith("~/") !== true
          )
          .map(
            (
              file: ReadonlyNative<
                NonNullable<Plan["items"][number]["files"]>[number]
              >
            ): string => `${item.name}: ${file.path}`
          )
    );
    if (unprotected.length > NO_INFERRED_DESTINATIONS) {
      throw new Error(
        `Cannot safely overwrite inferred installer destinations: ${unprotected.join(", ")}. Install plugins and providers separately, or give these registry files explicit ~/ targets before combining them with provider installation or --overwrite. No source was installed.`
      );
    }
  }
  const protectedFiles =
    plan.replacements.length > NO_REPLACEMENTS || protectedReplacement
      ? [...targets, ...retired.flat()]
      : [];
  if (!(options.fresh === true) && !(options.overwrite === true)) {
    await sourceHashes(cwd, protectedFiles, (target, digest) => {
      if (digest !== null && receipt[target] !== digest) {
        throw new Error(
          `${target} is modified or has no installed-source baseline. Review it and pass --overwrite to authorize replacing it. No source was installed.`
        );
      }
    });
  }
  const updateDependencies =
    options.reviewedReceipt === undefined
      ? await prepareDependencyUpdate(cwd, plan, {
          fresh: options.fresh,
          eve: plan.selection.eve,
        })
      : undefined;
  const staged: { readonly from: string; readonly to: string }[] = [];
  await mkdir(path.join(cwd, "chatjs"), { recursive: true });
  try {
    await installResolvedItems(plan.resolvedItems, cwd, overwrite);
    for (const { previous } of plan.replacements) {
      const from = path.join(cwd, "chatjs/tools", previous.id);
      const to = path.join(
        cwd,
        "chatjs",
        `replaced-${previous.id}-${randomUUID()}`
      );
      // oxlint-disable-next-line no-await-in-loop -- Record each completed rename before starting the next; rollback restores exactly staged providers and must not race an outstanding rename after failure.
      await rename(from, to);
      staged.push({ from, to });
    }
    await register();
    await updateCredentials(cwd, plan);
    await updateDependencies?.();
    await options.finalize?.();
    await recordInstalledSource(
      cwd,
      snapshotTargets.filter((target): boolean => {
        const previous = existing.get(target);
        // Registration can update rollback-only files. Refresh an existing baseline
        // only when the file was untouched beforehand; never bless user edits.
        if (!targets.includes(target)) {
          if (previous) {
            return receipt[target] === hash(previous);
          }
          return false;
        }
        return !previous || overwrite;
      }),
      plan.replacements.map(({ previous }) => `chatjs/tools/${previous.id}`)
    );
    // Commit the optional companion last. Its scaffolder owns partial directory
    // cleanup. All web files, including the receipt, are still protected here.
    await options.commitTarget?.();
  } catch (error) {
    // Restore old source even when shadcn or registration failed; new source may need repair.
    const restored = await Promise.allSettled([
      ...staged.map(
        async ({
          from,
          to,
        }: Readonly<(typeof staged)[number]>): Promise<void> => {
          await rename(to, from);
        }
      ),
      ...[...existing].map(
        async ([target, content]: ReadonlyNative<
          readonly [string, Buffer | null]
        >): Promise<void> => {
          await (content
            ? writeFile(path.join(cwd, target), content)
            : rm(path.join(cwd, target), { force: true }));
        }
      ),
    ]);
    const restorationErrors = restored.flatMap(
      (result: ReadonlyNative<(typeof restored)[number]>) => {
        if (result.status === "rejected") {
          return [String(result.reason)];
        }
        return [];
      }
    );
    throw new Error(
      `Installation did not complete. ${restorationErrors.length > NO_RESTORATION_ERRORS ? `Source restoration also failed: ${restorationErrors.join("; ")}. Preserve chatjs/replaced-* backups and restore source manually;` : "Previous provider source is preserved;"} newly installed source/dependencies may remain. Fix the reported problem and retry the same add command with --overwrite after reviewing partial source, or run chat-js sync after manual source integration. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
  await Promise.all(
    staged.map(
      async ({ to }: Readonly<(typeof staged)[number]>): Promise<void> => {
        await rm(to, { force: true, recursive: true });
      }
    )
  );
};
export { installPlan, plannedSourceTargets };
