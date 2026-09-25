---
name: pnpm workspace package installs
description: Avoid root-targeted package installation failures in this pnpm monorepo
---

In this pnpm workspace, the generic package installation helper can attempt `pnpm add` at the repository root, which fails with `ERR_PNPM_ADDING_TO_ROOT`. Install or update a dependency by targeting its owning workspace package instead.

**Why:** The dependency belongs in the artifact's own manifest; a root-targeted install is a scope mismatch, not evidence that the package is unavailable or incompatible.

**How to apply:** Use the package-management guidance, then run a filtered pnpm add for the package that owns the dependency (for example, `pnpm --filter @workspace/mobile add <package>`).