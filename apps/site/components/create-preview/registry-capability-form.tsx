"use client";

import { createCatalog } from "../../../../packages/registry/create-catalog";
import { useState } from "react";
import { registryItemTemplate } from "../../../../packages/registry/registry-source";
import { eveRegistriesSchema } from "../../../../packages/registry/eve-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { useInstallation } from "./installation-provider";

export const RegistryCapabilityForm = () => {
  const { installation, update } = useInstallation();
  const [address, setAddress] = useState("");
  const [template, setTemplate] = useState("");
  const [added, setAdded] = useState("");
  const [error, setError] = useState<string>();
  const namespace = address.trim().startsWith("@")
    ? address.trim().split("/")[0]
    : undefined;
  const custom =
    namespace !== undefined && !["@skills", "@chatjs"].includes(namespace);
  return (
    <details className="bg-muted/20 rounded-xl border border-dashed p-5">
      <summary className="cursor-pointer text-sm font-medium">
        Add a capability by address
      </summary>
      <form
        className="mt-4 max-w-xl space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!installation) {
            return;
          }
          const parsed = createCatalog.eveItem.choices.parseId.safeParse(
            address.trim()
          );
          if (!parsed.success) {
            setError(parsed.error.issues[0].message);
            return;
          }
          const source = custom
            ? installation.registrySources?.find(
                (item) => item.namespace === namespace
              )
            : undefined;
          if (
            source &&
            template.trim() &&
            template.trim() !== registryItemTemplate(source)
          ) {
            setError(`${namespace} is already mapped by an added registry.`);
            return;
          }
          const mapping = source
            ? registryItemTemplate(source)
            : template.trim();
          const registries = eveRegistriesSchema.safeParse({
            ...installation.eveRegistries,
            ...(custom && namespace !== undefined && mapping
              ? { [namespace]: mapping }
              : {}),
          });
          if (!registries.success) {
            setError(registries.error.issues[0].message);
            return;
          }
          if (
            custom &&
            namespace !== undefined &&
            registries.data[namespace] === undefined
          ) {
            setError(`Enter the registry URL template for ${namespace}.`);
            return;
          }
          const accepted = update({
            ...installation,
            eve: [...new Set([...(installation.eve ?? []), parsed.data])],
            eveRegistries: registries.data,
          });
          if (!accepted) {
            setError("Check for conflicting selections in Agent.");
            return;
          }
          setAdded(parsed.data);
          setAddress("");
          setTemplate("");
          setError(undefined);
        }}
      >
        <label htmlFor="registry-item" className="block space-y-1 text-sm">
          Registry item
          <Input
            id="registry-item"
            aria-label="Registry item"
            placeholder="@skills/owner/repository/skill or HTTPS item URL"
            value={address}
            onChange={(event) => {
              setAdded("");
              setAddress(event.target.value);
            }}
          />
        </label>
        {custom && (
          <label
            htmlFor="registry-template"
            className="block space-y-1 text-sm"
          >
            Registry URL template
            <Input
              id="registry-template"
              aria-label="Registry URL template"
              placeholder="https://registry.example/r/{name}.json"
              value={template}
              onChange={(event) => {
                setTemplate(event.target.value);
              }}
            />
          </label>
        )}
        <p className="text-muted-foreground text-xs">
          Use a native EVE item address when the publisher does not provide a
          browsable registry index.
        </p>
        {added && (
          <output className="block text-sm break-all">
            Added {added} to your agent.
          </output>
        )}
        {error !== undefined && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" variant="outline" size="sm">
          Add capability
        </Button>
      </form>
    </details>
  );
};
