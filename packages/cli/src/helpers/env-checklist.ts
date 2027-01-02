import { resolveInfrastructure } from "../../../registry/infrastructure";
import { AUTH_PROVIDERS } from "#cli/types";
import type { AuthProvider, Gateway } from "#cli/types";
import { gatewayEnvRequirements } from "./config-requirements";
import { authEnvRequirements } from "../../../registry/installation";

interface EnvRequirement {
  readonly description?: string;
  readonly options: readonly (readonly string[])[];
}

interface EnvSection {
  readonly title: string;
  readonly requirements: readonly EnvRequirement[];
  readonly hint?: string;
}

interface EnvChecklistInput {
  readonly infrastructure?: Pick<
    ReturnType<typeof resolveInfrastructure>,
    "channelOnly" | "appSecrets" | "appGateway" | "workflows"
  >;
  readonly gateway: Gateway;
  readonly gatewayRequirements?: readonly EnvRequirement[];
  readonly storageRequirements?: readonly EnvRequirement[];
  readonly sandboxRequirements?: readonly EnvRequirement[];
  readonly auth: Readonly<Record<AuthProvider, boolean>>;
  readonly itemRequirements?: readonly EnvRequirement[];
}

const firstRequirement = 0;
const singleAlternative = 1;

const uniqueRequirements = (
  requirements: readonly EnvRequirement[],
  seen: Set<string>
): EnvRequirement[] =>
  requirements.filter((requirement) => {
    const key = JSON.stringify(
      requirement.options
        .map((option) => JSON.stringify(option.toSorted()))
        .toSorted()
    );
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });

export const collectEnvChecklist = (input: EnvChecklistInput): EnvSection[] => {
  const { channelOnly, appSecrets, appGateway, workflows } =
    input.infrastructure ?? resolveInfrastructure({});
  const auth = Object.keys(authEnvRequirements)
    .filter((provider): provider is AuthProvider =>
      AUTH_PROVIDERS.some((candidate) => candidate === provider)
    )
    .flatMap((provider) =>
      input.auth[provider] ? [authEnvRequirements[provider]] : []
    );
  const sections: EnvSection[] = [
    {
      title: "App secrets",
      requirements: [
        {
          options: [appSecrets],
        },
      ],
      hint: channelOnly
        ? "Generate each secret separately. Share only BOARD_WORKER_SECRET with the worker."
        : "Run openssl rand -base64 32 twice. Use a different value for each secret.",
    },
    ...(workflows === "external"
      ? [
          {
            title: channelOnly
              ? "Connected Board worker"
              : "Connected Chat worker",
            requirements: [{ options: [["EVE_INTERNAL_ORIGIN"]] }],
            hint: channelOnly
              ? "Set BOARD_APP_ORIGIN on the worker."
              : "Set CHAT_APP_ORIGIN and run workflow setup on the worker. Verify Chat with bun run eve:check.",
          },
        ]
      : []),
    { title: "Database", requirements: [{ options: [["DATABASE_URL"]] }] },
    {
      title: "Model gateway",
      requirements: appGateway
        ? (input.gatewayRequirements ??
          gatewayEnvRequirements[input.gateway] ??
          [])
        : [],
    },
    { title: "File storage", requirements: input.storageRequirements ?? [] },
    {
      title: "Agent sandbox",
      requirements:
        workflows === "external" ? [] : (input.sandboxRequirements ?? []),
    },
    { title: "Sign-in", requirements: auth },
    {
      title: "Selected plugins and tools",
      requirements: [...(input.itemRequirements ?? [])],
    },
  ];
  const seen = new Set<string>();
  return sections
    .map((section) => ({
      ...section,
      requirements: uniqueRequirements(section.requirements, seen),
    }))
    .filter(({ requirements }) => requirements.length > 0);
};

export const formatEnvChecklist = (sections: readonly EnvSection[]): string => {
  const blocks = sections.map(({ title, requirements, hint }) => {
    const singleChoice =
      requirements.length === singleAlternative &&
      requirements[firstRequirement].options.length > singleAlternative;
    const lines = requirements.map((requirement) => {
      const { options } = requirement;
      if (options.length === singleAlternative) {
        return options
          .flat()
          .map((name) => `    ${name}`)
          .join("\n");
      }
      const alternatives = options.map((names) =>
        names.map((name) => `      ${name}`).join("\n")
      );
      if (singleChoice) {
        return alternatives.join("\n    or\n");
      }
      const choiceLabel = requirement.description?.trim() ?? "";
      const heading =
        choiceLabel === ""
          ? "    Choose one"
          : `    ${choiceLabel} (choose one)`;
      return [heading, alternatives.join("\n    or\n")].join("\n");
    });
    return [
      `  ${title}${singleChoice ? " (choose one)" : ""}`,
      ...lines,
      ...(hint === undefined ? [] : [`    ${hint}`]),
    ].join("\n");
  });
  return blocks.join("\n\n");
};
