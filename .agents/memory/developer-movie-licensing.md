---
name: Developer movie licensing
description: Per-developer permissions and media delivery for the Vitu developer API.
---

Vitu developer accounts with active API access can browse all published catalog movies without per-account movie licensing. The API returns movie metadata plus signed video-file URLs; video URLs are temporary and should not be treated as permanent ownership or public catalog links.

**Why:** The user clarified that the developer API catalog should include all available published movies, not only manually licensed titles.

**How to apply:** Enforce publication status and active developer access, but do not filter API list, detail, or stream responses by per-developer movie-license assignments. Keep signed media URLs time-limited.
