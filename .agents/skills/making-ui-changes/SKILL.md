---
name: making-ui-changes
description: Read before changing any component, page, or styles. Five moves to change UI without silently breaking another screen - reuse before you create, cover every state, check the blast radius, prove it with a visual test, kill flake at the source.
---

# Making UI changes

Run these five moves on any UI change.

## 1. Reuse before you create

Search for an existing component and extend it (`variant="danger"`, a new prop) instead of adding a near-copy. Two components that look the same drift apart. Build net-new only when nothing fits - then it goes through move 2.

## 2. Cover every state, in the same change

Add or update a story or capture for each changed state in the same change. Use [economical visual tests](../economical-visual-tests/SKILL.md) to group related states. If coverage is missing, set up the [Vitest browser harness](../vitest-visual-testing/SKILL.md) first.

## 3. Check the blast radius

Editing a shared component changes every screen that imports it. Grep the importers, decide which ones this touches, and make sure each has a story/capture so the diff will catch it.

## 4. Prove it with a visual test

Inspect the diff [during development](../check-visual-changes/SKILL.md) or [triage the PR check](../triage-visual-changes/SKILL.md). Investigate unexpected changes to other stories before accepting any diff.

## 5. Kill flake at the source

Control the clock, live data, animation and randomness in the capture. Never accept a flaky diff or disable the check.

## ChatJS coverage

Keep the [mandatory UI trigger](../../../AGENTS.md#testing) in the repository instructions. For Chat routes and page states, follow the [capture workflow](../../../packages/chat-visual-tests/AGENTS.md) in the same change, including changes made through mirrored registry source.
