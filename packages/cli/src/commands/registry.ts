import { checkTarget } from "../authoring/target";
import { Command, Argument } from "commander";
import { directories } from "../../../registry/item-conventions";
import { watch } from "node:fs";
import { fork } from "node:child_process";
import { createServer } from "node:http";
import { z } from "zod";
import { handleError } from "#cli/utils/handle-error";
import { addItem, initRegistry } from "../authoring/scaffold";
import { buildRegistry, writeRegistry } from "../authoring/project";

export const registry = new Command("registry").description(
  "Author and validate a local ChatJS registry"
);

const run = async (action: () => Promise<void>) => {
  try {
    await action();
  } catch (error) {
    handleError(error);
  }
};

registry
  .command("init <directory>")
  .description("Create a registry directory")
  .option("--name <name>", "Public registry name (defaults to the directory)")
  .action(async (directory: string, options: { name?: string }) => {
    await run(async () => {
      await initRegistry(directory, options.name);
      console.log(
        `cd ${directory} && bun install\nThen run bunx chat-js registry add gateway ${directory}`
      );
    });
  });

registry
  .command("add")
  .description("Scaffold a new item")
  .addArgument(new Argument("<kind>").choices(Object.keys(directories)))
  .argument("[id]", "Defaults to the registry name if it is a valid item ID")
  .action(async (kind: keyof typeof directories, id?: string) => {
    await run(async () => {
      console.log(`Created ${await addItem(process.cwd(), kind, id)}`);
    });
  });

for (const command of ["check", "build"]) {
  const action = registry
    .command(command)
    .description(
      command === "check"
        ? "Check definitions, entries and dependencies"
        : "Validate and emit public/r"
    );
  if (command === "check") {
    action
      .option("--target <app>", "Type-check against an installed app")
      .option("--item <name>", "Select the distributed item for --target");
  }
  action.action(
    async ({
      target,
      item,
    }: {
      readonly target?: string;
      readonly item?: string;
    }) => {
      await run(async () => {
        const root = process.cwd();
        const output = await buildRegistry(root);
        if (target !== undefined) {
          const name = await checkTarget(target, output, item);
          console.log(`Type-checked ${name} against ${target}.`);
        } else if (item !== undefined) {
          throw new Error("Use --item with --target <app>.");
        }
        if (command === "build") {
          await writeRegistry(root, output);
        }
        if (process.send && command === "check") {
          process.send([...output]);
          return;
        }
        console.log(
          `${command === "build" ? "Built public/r" : "Validated registry"}\n${[...output.keys()].join("\n")}`
        );
      });
    }
  );
}

registry
  .command("dev")
  .description("Serve local item JSON on loopback")
  .option("--port <port>", "port", "4321")
  .action(async ({ port }: { readonly port: string }) => {
    await run(async () => {
      const root = process.cwd();
      const host = "127.0.0.1";
      const number = z.coerce.number().int().min(1).max(65_535).parse(port);
      let output = await buildRegistry(root);
      createServer((req, res) => {
        const content = output.get((req.url ?? "").replace(/^\/r\//u, ""));
        res.writeHead(content === undefined ? 404 : 200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(content ?? "null");
      }).listen(number, host, () => {
        console.log(`http://${host}:${number}/r/registry.json`);
      });
      // Isolate rebuilds so even transitive item.ts imports reload. Serve the last good snapshot.
      let running = false;
      let pending = false;
      const rebuild = () => {
        if (running) {
          pending = true;
          return;
        }
        running = true;
        const child = fork(process.argv[1], ["registry", "check"]);
        child.once("message", (message: unknown) => {
          output = new Map(
            z.array(z.tuple([z.string(), z.string()])).parse(message)
          );
          console.log("Registry updated");
        });
        child.once("close", () => {
          running = false;
          if (pending) {
            pending = false;
            rebuild();
          }
        });
      };
      let timer: NodeJS.Timeout | undefined;
      watch(root, { recursive: true }, (_event, filename) => {
        if (
          filename === null ||
          /^(?:node_modules|public|\.)/u.test(filename)
        ) {
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(rebuild, 150);
      });
    });
  });
