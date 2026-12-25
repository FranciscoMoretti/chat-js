---
name: review-docs
description: Review and fix ChatJS Blume documentation and MDX files. Use when checking docs for correctness, broken links, stale examples, unclear prose, or consistency with the implementation.
---

# Review ChatJS documentation

Use the [documentation rules](../../../apps/docs/AGENTS.md#information-architecture) to locate the page that owns each decision. Check that other pages link to the relevant section. Read each target completely and verify examples, paths, terminology and behavior against the repository.

For plugin examples, compare the [matched release](../../../apps/docs/reference/plugin-api.mdx#release-compatibility) with the working tree. Check the files produced by `registry add plugin`, the installed app’s exports and the CLI diagnostics. Read the generated project's README when present. Verify its paths outside the monorepo and keep release-specific instructions scoped to that release.

Fix directly when the correct change is clear:

- Typos, grammar, formatting, and unclear phrasing
- Broken links and incorrect paths
- Stale examples with an evident replacement in the codebase
- Missing imports and inconsistent terminology
- Dead external links

Report only issues that require a product, architecture, or domain decision. Summarize edited files and list any remaining decisions with context and concrete options.
