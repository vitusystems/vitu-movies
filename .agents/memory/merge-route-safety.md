---
name: Route merge safety
description: Check automatically merged routes as well as files with explicit conflicts.
---

After a rebase involving similar Express routes, typecheck the merged backend and compare automatically merged route files against both source versions.

**Why:** An automatic merge moved statements between unrelated VJ handlers without leaving conflict markers, including ownership checks and account-management code. Resolving only the listed conflicts would have left broken routes.

**How to apply:** Treat a marker-free merge as unverified until typechecking and focused route/permission checks pass. Preserve both branches' intended behavior, rather than merely correcting undefined variables.
