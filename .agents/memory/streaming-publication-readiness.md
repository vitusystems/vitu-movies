---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** Neither public catalog visibility nor a new-movie notification may happen until every required video has finished HLS chunk processing and is ready to play. The admin dashboard must show processing status and percentage.

**Why:** The user explicitly required this behavior for both Admin and VJ uploads.

**How to apply:** Enforce readiness server-side across create and edit paths; don't treat completion of the source-file upload as streaming readiness. Keep admins informed of active preparation progress.