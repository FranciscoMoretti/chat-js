import { sponsors } from "../packages/brand/src/sponsors";

const creditedSponsors = [
  ...sponsors.filter(({ tier }) => tier === "featured"),
  ...sponsors.filter(({ tier }) => tier === "supporter"),
];

const links = creditedSponsors.map(({ github, name, website }) => {
  const profile = `https://github.com/${encodeURIComponent(github)}`;
  const href = Bun.escapeHTML(website ?? profile);
  return `<a href="${href}"><img src="${profile}.png?size=48" width="24" height="24" alt=""> ${Bun.escapeHTML(name)}</a>`;
});

const start = "<!-- sponsor-credits:start -->";
const end = "<!-- sponsor-credits:end -->";
const block =
  /<!-- sponsor-credits:start -->[\s\S]*?<!-- sponsor-credits:end -->/u;
const credits = links.length > 0 ? `<p>\n${links.join(" ·\n")}\n</p>\n` : "";

const files = await Promise.all(
  ["README.md", "packages/cli/README.md"].map(async (path) => {
    const file = Bun.file(new URL(`../${path}`, import.meta.url));
    const markdown = await file.text();
    if (!block.test(markdown)) {
      throw new Error(`Missing sponsor credits section in ${path}`);
    }
    return { file, markdown };
  })
);

await Promise.all(
  files.map(async ({ file, markdown }) => {
    const updated = markdown.replace(block, () => `${start}\n${credits}${end}`);
    if (updated !== markdown) {
      await Bun.write(file, updated);
    }
  })
);
