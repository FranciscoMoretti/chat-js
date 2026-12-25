# Documentation instructions

These instructions apply to `apps/docs/`.

## Project

- Author Blume MDX with `title` and `description` in YAML frontmatter.
- Keep navigation, theme, and settings in `blume.config.ts`.
- Search existing pages before adding content and make the smallest complete change.
- Run `bun docs:links` after changing internal links or navigation. To check the rendered links and anchors, run `bun run --cwd apps/docs build` followed by `bun run --cwd apps/docs docs:audit`.

## Information architecture

- `core/`: user-facing concepts, behavior, expectations, and configuration.
- Put task guides next to the feature they teach. Use `development/` for local workflows shared across starters. Separate independent packages from framework contracts.
- Use the generated starter as the source of truth for commands and test scripts. Label starter-specific behavior. Keep maintainer workflows and copied application implementations out of user guides.
- Describe available features from the released CLI and registry. Avoid relative release promises. Check CLI flags, plugin entries and authoring examples against their source before publishing.
- `reference/`: exhaustive lookup material such as variables, schemas, and defaults.
- Keep pages single-purpose. Define [design principles](core/architecture.mdx#design-principles) in Architecture, [composition concepts](core/composition.mdx) in Composition and [public plugin contracts](reference/plugin-api.mdx) in the plugin docs. Link to [registry development](../../packages/registry/DEVELOPMENT.md) from maintainer guidance. Reference the owning section wherever a rule is enforced.
- Apply the third-app test to every page in the **Concepts** sidebar group. A developer building a different application with no optional plugins installed should be able to use the main explanation. Teach the shared decisions, contracts and defaults first. Keep starter comparisons and examples short and clearly labeled.
- Throughout the docs, put application behavior under Applications, optional feature behavior on the plugin or tool page, provider setup in the relevant guide and exact contracts in Reference. Link to those pages instead of repeating their implementation details. Identify the scope of a requirement before presenting it as a default.
- On concept and overview pages, use the subtitle to describe the subject and define it before introducing a particular app, plugin, file or command. Put worked examples after the concepts they illustrate. Hands-on guides can open with what the reader will build.
- Update `blume.config.ts` and relevant overview pages when adding, moving, or removing pages.

## Writing

- Use second-person voice and put prerequisites before procedural steps.
- Test code examples and add language tags to code fences.
- Use docs-root-relative page links such as `/core/architecture`. Blume adds the deployment base so the link works with or without a trailing slash. Use descriptive image alt text and Mermaid for diagrams.
- Avoid em dashes and semicolons in prose.
- Do not guess about behavior. Verify it against the code or request the missing decision.
