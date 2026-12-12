import type { defineAgent } from "eve";

type Agent = Parameters<typeof defineAgent>[0];
interface Host {
  workflow?: NonNullable<Agent["experimental"]>["workflow"];
  unattended?: boolean;
}

/** Native agents supply a static model or session resolver. Web hosts add
 * bundling and workflow settings without changing the agent's tool policy. */
export const projectAgent = <
  Options extends { model: unknown } & Pick<
    Agent,
    "build" | "experimental" | "limits"
  >,
>(
  options: Options,
  host?: Host
) => {
  if (!host) {
    return options;
  }
  return {
    ...options,
    build: {
      ...options.build,
      externalDependencies: [
        ...new Set([
          "pino",
          "pino-pretty",
          "thread-stream",
          "typescript",
          ...(options.build?.externalDependencies ?? []),
        ]),
      ],
    },
    ...(host.workflow && {
      experimental: { ...options.experimental, workflow: host.workflow },
    }),
    ...(host.unattended === true && {
      // An unattended worker has no UI for EVE session usage prompts.
      limits: { ...options.limits, sessionUsage: () => false },
    }),
  };
};
