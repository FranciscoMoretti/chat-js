import {
  applications,
  pluginItemFor,
} from "../../../../packages/registry/applications";
import { createCatalog } from "../../../../packages/registry/create-catalog";
import {
  authProviderLabels,
  defaultAuthProviders,
} from "../../../../packages/registry/installation";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";
import { SetupProviderMark } from "./setup-provider-mark";
import { useInstallation } from "./installation-provider";
import type { CreateIcon } from "../../../../packages/registry/create-icons";

const authTiles = {
  github: { title: "GitHub", icon: "setup/github" },
  google: { title: "Google", icon: "setup/google" },
  vercel: { title: "Vercel", icon: "setup/vercel" },
} satisfies Record<
  (typeof createCatalog.auth.choices)[number],
  { title: string; icon: CreateIcon }
>;

export const AppAccess = () => {
  const {
    installation,
    ui,
    update,
    requestedPlugins: plugins,
    setPlugins,
  } = useInstallation();
  if (!installation || !applications[ui].web) {
    return null;
  }
  const selected = installation.auth ?? defaultAuthProviders;
  const desktop = createCatalog.electron.pluginId;
  return (
    <>
      <section aria-label="Platforms" className="border-t p-4 text-sm">
        <h2 className="mb-2 font-medium">Platforms</h2>
        <div className="text-muted-foreground text-xs">Web is included.</div>
        {pluginItemFor(applications[ui], desktop) && (
          <label className="mt-3 flex cursor-pointer items-center justify-between gap-3">
            {createCatalog.electron.label}
            <Checkbox
              aria-label={createCatalog.electron.label}
              checked={plugins.includes(desktop)}
              onCheckedChange={(enabled) => {
                setPlugins(
                  enabled
                    ? [...plugins, desktop]
                    : plugins.filter((id) => id !== desktop)
                );
              }}
            />
          </label>
        )}
      </section>
      <section aria-label="Authentication" className="border-t p-4 text-sm">
        <h2 className="font-medium">Authentication</h2>
        <p className="text-muted-foreground mt-1 mb-2 text-xs">
          Choose at least one sign-in provider.
        </p>
        {createCatalog.auth.choices.map((provider) => {
          const checked = selected.includes(provider);
          const { title, icon } = authTiles[provider];
          return (
            <label
              key={provider}
              className="flex min-h-10 cursor-pointer items-center gap-3"
            >
              <SetupProviderMark icon={icon} />
              <span className="flex-1">{title}</span>
              <Checkbox
                aria-label={authProviderLabels[provider]}
                checked={checked}
                disabled={checked && selected.length === 1}
                onCheckedChange={(enabled) => {
                  update({
                    ...installation,
                    auth: enabled
                      ? [...selected, provider]
                      : selected.filter((id) => id !== provider),
                  });
                }}
              />
            </label>
          );
        })}
      </section>
    </>
  );
};
