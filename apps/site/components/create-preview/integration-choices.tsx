import { eveCompositionIssue } from "../../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { factoryCapabilityIssue } from "../create-factory-agent";
import { CapabilityRow } from "./capability-row";
import { FeatureChoices } from "./installation-choices";
import { integrationInfo } from "./integration-catalog";
import type { useCatalogChoices } from "./catalog-choices";

export type CatalogControls = Pick<
  ReturnType<typeof useCatalogChoices>,
  "board" | "enabled" | "externalRegistryUrls" | "toggle"
>;

export const IntegrationDetails = ({ item }: { item: EveCatalogItem }) => {
  const { setup, template } = integrationInfo(item);
  return (
    <>
      {setup !== undefined && <p>{setup}</p>}
      {item.environment.length > 0 && (
        <div className="mt-2 space-y-1">
          <p className="text-foreground font-medium">
            {template && item.setup
              ? "Self-managed credentials"
              : "Environment variables"}
          </p>
          {item.environment.map((name) => (
            <code className="block break-all" key={name}>
              {name}
            </code>
          ))}
        </div>
      )}
      {item.requires !== undefined && (
        <p className="mt-2">
          Requires EVE <code>{item.requires}</code>
        </p>
      )}
    </>
  );
};

export const IntegrationChoices = ({
  items,
  apps,
  controls,
  search = false,
}: {
  items: readonly EveCatalogItem[];
  apps?: readonly InstallationCatalogItem[];
  controls: CatalogControls;
  search?: boolean;
}) => {
  const { board, enabled, externalRegistryUrls, toggle } = controls;
  return (
    <div className={search ? "grid gap-2" : "grid gap-3 md:grid-cols-2"}>
      {apps && apps.length > 0 && (
        <FeatureChoices
          items={apps}
          compact
          className="contents"
          idPrefix={search ? "search-" : ""}
        />
      )}
      {items.map((item) => {
        const info = integrationInfo(item);
        const issue = board
          ? factoryCapabilityIssue(item.id)
          : eveCompositionIssue(item.id);
        return (
          <CapabilityRow
            key={item.id}
            title={item.title}
            visualId={info.visualId}
            category={item.category}
            description={item.description}
            source={item.source}
            badges={info.badges}
            registryUrl={externalRegistryUrls.get(item.id)}
            requiresChatJS={item.requiresChatJS}
            docs={info.docs}
            details={<IntegrationDetails item={item} />}
            reason={issue}
            testId={`${search ? "search-" : ""}eve-${item.id}`}
            controlId={`${search ? "search-" : ""}capability-${item.id}`}
            controlLabel={
              item.category === "channel"
                ? item.title
                : `${item.title} (${item.id})`
            }
            checked={enabled.includes(item.id)}
            disabled={board && issue !== undefined}
            onCheckedChange={(checked) => {
              toggle(item.id, checked);
            }}
          />
        );
      })}
    </div>
  );
};
