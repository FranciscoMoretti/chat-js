"use client";

import { startingInstallation } from "../create-model";
import { useState } from "react";
import { ArrowUpRight, Database, Plus } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/alert-dialog";
import {
  registryItemTemplate,
  registrySourceSchema,
  registrySourcesSchema,
} from "../../../../packages/registry/registry-source";
import { useInstallation } from "./installation-provider";
import {
  fetchRegistryCatalog,
  registryAccent,
  registryDiscoveryUrl,
} from "./registry-sources";

export const RegistrySourcesPanel = () => {
  const {
    installation,
    update,
    addRegistry,
    registryResults,
    retryRegistries,
  } = useInstallation();
  const [open, setOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [url, setUrl] = useState("");
  const [namespace, setNamespace] = useState("");
  const [itemTemplate, setItemTemplate] = useState("");
  const [formError, setFormError] = useState<string>();
  const [loading, setLoading] = useState(false);

  if (!installation) {
    return null;
  }
  const sources = installation.registrySources ?? [];
  const add = async () => {
    setFormError(undefined);
    const source = registrySourceSchema.safeParse({
      url,
      namespace: advanced ? namespace.trim() || undefined : undefined,
      itemTemplate: advanced ? itemTemplate.trim() || undefined : undefined,
    });
    if (!source.success) {
      setFormError(source.error.issues[0].message);
      return;
    }
    const next = registrySourcesSchema.safeParse([...sources, source.data]);
    if (!next.success) {
      setFormError(next.error.issues[0].message);
      return;
    }
    const scope = source.data.namespace;
    if (
      scope !== undefined &&
      (sources.some((existing) => existing.namespace === scope) ||
        (installation.eveRegistries?.[scope] !== undefined &&
          installation.eveRegistries[scope] !==
            registryItemTemplate(source.data)))
    ) {
      setFormError(`${scope} is already in use. Choose a different namespace.`);
      return;
    }
    setLoading(true);
    try {
      const catalog = await fetchRegistryCatalog(
        registryDiscoveryUrl(source.data)
      );
      addRegistry(source.data, catalog);
      setOpen(false);
      setAdvanced(false);
      setUrl("");
      setNamespace("");
      setItemTemplate("");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not load the registry."
      );
    }
    setLoading(false);
  };
  return (
    <section
      id="agent-registries"
      aria-label="External registries"
      className="scroll-mt-20 lg:scroll-mt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pe-8">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Database aria-hidden="true" className="size-4" />
          Registries
        </h2>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (!loading) {
              setOpen(next);
            }
          }}
        >
          <DialogTrigger render={<Button size="sm" variant="outline" />}>
            <Plus aria-hidden="true" />
            Add registry
          </DialogTrigger>
          <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto motion-reduce:animate-none!">
            <DialogHeader>
              <DialogTitle>Add registry</DialogTitle>
              <DialogDescription>
                Browse a public EVE registry or a shadcn registry with ChatJS
                tools, plugins, gateways and sandboxes.
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!loading) {
                  void add();
                }
              }}
            >
              <label
                className="block space-y-2 text-sm"
                htmlFor="registry-index-url"
              >
                <span>Registry index URL</span>
                <Input
                  id="registry-index-url"
                  type="url"
                  placeholder="https://example.com/r/registry.json"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setFormError(undefined);
                  }}
                />
              </label>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                className="-mx-2"
                aria-expanded={advanced}
                aria-controls="registry-install-addresses"
                onClick={() => {
                  setAdvanced(!advanced);
                }}
              >
                Installation addresses
              </Button>
              {advanced && (
                <div id="registry-install-addresses" className="space-y-3">
                  <label
                    className="block space-y-2 text-sm"
                    htmlFor="registry-source-namespace"
                  >
                    <span>EVE namespace (optional)</span>
                    <Input
                      id="registry-source-namespace"
                      placeholder="@example"
                      value={namespace}
                      onChange={(event) => {
                        setNamespace(event.target.value);
                        setFormError(undefined);
                      }}
                    />
                  </label>
                  <label
                    className="block space-y-2 text-sm"
                    htmlFor="registry-source-template"
                  >
                    <span>Item URL template (optional)</span>
                    <Input
                      id="registry-source-template"
                      placeholder="https://example.com/r/{name}.json"
                      value={itemTemplate}
                      onChange={(event) => {
                        setItemTemplate(event.target.value);
                        setFormError(undefined);
                      }}
                    />
                  </label>
                  <p className="text-muted-foreground text-xs">
                    By default, item JSON files sit next to the index. Add a
                    template if the publisher uses a different path.
                  </p>
                </div>
              )}
              {formError !== undefined && (
                <p className="text-destructive text-sm" role="alert">
                  {formError}
                </p>
              )}
              <DialogFooter>
                <Button type="submit" disabled={loading}>
                  {loading ? "Loading registry…" : "Add registry"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
        ChatJS and EVE are included. Add a registry to browse its capabilities
        in Create.
      </p>
      {sources.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {sources.map((source) => {
            const result = registryResults?.[registryDiscoveryUrl(source)];
            const catalog =
              result && "catalog" in result ? result.catalog : undefined;
            const { hostname } = new URL(source.url);
            const title = catalog?.title ?? hostname;
            const active = new Set([
              installation.gateway,
              installation.sandbox,
              ...installation.tools,
              ...installation.plugins,
              ...(installation.eve ?? []),
            ]);
            const selected = (source.selected ?? []).filter((id) =>
              active.has(id)
            );
            const count = selected.length;
            return (
              <li
                key={source.url}
                data-registry-accent={registryAccent(source.url)}
                className="registry-source-card flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <p className="registry-source-name text-sm font-medium break-words">
                    {title}
                    {source.namespace === undefined
                      ? ""
                      : ` · ${source.namespace}`}
                  </p>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-muted-foreground flex w-fit max-w-full items-center gap-1 text-xs underline-offset-4 hover:underline"
                    title={source.url}
                  >
                    <span className="truncate">
                      Registry index · {hostname}
                    </span>
                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-3 shrink-0"
                    />
                  </a>
                  {catalog && (
                    <p className="text-muted-foreground text-xs">
                      {count} selected
                      {catalog.skipped > 0
                        ? " · Some items could not be loaded"
                        : ""}
                    </p>
                  )}
                  {result === undefined && (
                    <output className="text-muted-foreground text-xs">
                      Loading registry…
                    </output>
                  )}
                  {result && "error" in result && (
                    <div>
                      <p role="alert" className="text-destructive text-xs">
                        {result.error} Your selections are saved.
                      </p>
                      <Button
                        size="sm"
                        variant="link"
                        className="h-auto p-0"
                        onClick={retryRegistries}
                      >
                        Retry registry
                      </Button>
                    </div>
                  )}
                  {source.itemTemplate !== undefined && (
                    <p className="text-muted-foreground text-xs break-all">
                      {source.itemTemplate}
                    </p>
                  )}
                </div>
                <AlertDialog>
                  <AlertDialogTrigger
                    aria-label={`Remove ${title}`}
                    render={<Button variant="ghost" size="sm" />}
                  >
                    Remove
                  </AlertDialogTrigger>
                  <AlertDialogContent className="motion-reduce:animate-none!">
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remove {title}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        {count === 0
                          ? "This removes the registry from your catalog."
                          : `This removes the registry and its ${count} selected ${count === 1 ? "item" : "items"} from your app configuration.`}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={() => {
                          const removed = new Set(selected);
                          const eve = installation.eve?.filter(
                            (id) => !removed.has(id)
                          );
                          const eveRegistries = Object.fromEntries(
                            Object.entries(
                              installation.eveRegistries ?? {}
                            ).filter(
                              ([scope]) =>
                                scope !== source.namespace ||
                                eve?.some((id) =>
                                  id.startsWith(`${scope}/`)
                                ) === true
                            )
                          );
                          const remaining = sources.filter(
                            (existing) => existing.url !== source.url
                          );
                          update({
                            ...installation,
                            ...(installation.gateway !== undefined &&
                              removed.has(installation.gateway) && {
                                gateway: startingInstallation.gateway,
                                agent: installation.agent && {
                                  ...installation.agent,
                                  model: undefined,
                                },
                              }),
                            ...(installation.sandbox !== undefined &&
                              removed.has(installation.sandbox) && {
                                sandbox: startingInstallation.sandbox,
                              }),
                            tools: installation.tools.filter(
                              (id) => !removed.has(id)
                            ),
                            plugins: installation.plugins.filter(
                              (id) => !removed.has(id)
                            ),
                            eve,
                            eveRegistries: Object.keys(eveRegistries).length
                              ? eveRegistries
                              : undefined,
                            registrySources: remaining.length
                              ? remaining
                              : undefined,
                          });
                        }}
                      >
                        Remove registry
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
