import { ArrowUpRight } from "lucide-react";
import { CapabilityVisual } from "./capability-visual";
import { useIntegrationCatalog } from "./catalog-choices";
import { useInstallation } from "./installation-provider";
import { IntegrationDetails } from "./integration-choices";
import { integrationInfo } from "./integration-catalog";

export const IntegrationChecklist = () => {
  const { ui } = useInstallation();
  const { integrations, error, isLoading, hasSelection } =
    useIntegrationCatalog();
  const steps = integrations.filter(
    (item) =>
      item.setup ||
      item.environment.length > 0 ||
      [
        "connection",
        "channel",
        "extension",
        "memory",
        "instrumentation",
      ].includes(item.category)
  );
  const hasNative = steps.some((item) => !integrationInfo(item).template);
  if (
    !hasSelection ||
    (steps.length === 0 && error === undefined && !isLoading)
  ) {
    return null;
  }
  return (
    <fieldset
      aria-label="Integration setup"
      className="w-full min-w-0 space-y-2 text-sm"
    >
      <legend className="font-medium">Integration setup</legend>
      {isLoading && (
        <p className="text-muted-foreground text-xs">
          Checking selected integrations…
        </p>
      )}
      {error !== undefined && (
        <p role="alert" className="text-muted-foreground text-xs">
          Some requirements are unavailable. Check the generated setup files
          after installation.
        </p>
      )}
      {hasNative && (
        <p className="text-muted-foreground text-xs">
          Follow{" "}
          <code className="break-all">
            {ui === "board"
              ? "integrations/factory/chatjs/eve-setup.md"
              : "chatjs/eve-setup.md"}
          </code>{" "}
          for provider setup.
        </p>
      )}
      <ul className="divide-y rounded-md border px-3 empty:hidden [&_img]:grayscale">
        {steps.map((item) => {
          const info = integrationInfo(item);
          return (
            <li className="flex min-w-0 items-start gap-3 py-3" key={item.id}>
              <CapabilityVisual id={info.visualId} category={item.category} />
              <div className="text-muted-foreground min-w-0 flex-1 space-y-1 text-xs">
                <a
                  href={info.docs}
                  rel="noreferrer"
                  target="_blank"
                  className="text-foreground inline-flex max-w-full items-center gap-1 font-medium hover:underline"
                >
                  <span className="break-words">{item.title}</span>
                  <ArrowUpRight
                    className="size-3 shrink-0"
                    aria-hidden="true"
                  />
                </a>
                {info.setup === undefined && (
                  <p>Review the provider’s configuration guide.</p>
                )}
                <IntegrationDetails item={item} />
              </div>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
};
