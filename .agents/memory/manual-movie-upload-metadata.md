---
name: Manual movie upload metadata
description: Vitu's current mixed manual and optional ID-assisted VJ movie upload flow.
---

Keep manual movie upload available. ID-assisted metadata lookup is an optional capability that admins can enable per VJ. Enabled VJs use their own TMDB API key for TMDB and IMDb ID lookups; save it encrypted on the VJ account, never return it in profile data, and require the VJ's PIN to reveal it. Use the saved key automatically for metadata lookups. Streaming details are not collected during upload.

**Why:** the user later requested an optional VJ ID-assisted workflow alongside manual upload and asked that each VJ's API key be saved for reuse but protected by a PIN.

**How to apply:** preserve manual upload and per-VJ permission gating when changing upload forms or routes. Treat saved API keys as credentials: encrypt at rest, avoid logging them or exposing them through ordinary profile responses, and enforce PIN verification for reveal.
