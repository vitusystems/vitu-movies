---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** Neither public catalog visibility nor a new-movie notification may happen until every required video has finished HLS chunk processing and is ready to play. Notify subscribers after successful VJ publication. Admins can manage all failed jobs; VJs can manage only their own. Deleting a failed job removes its processing record, not the uploaded source.

**Why:** The user explicitly required this behavior for both Admin and VJ uploads, plus ownership-scoped failed-job controls and source preservation on delete.

**How to apply:** Enforce readiness server-side across create and edit paths; don't treat completion of the source-file upload as streaming readiness. Keep admins informed of active preparation progress. Send notifications only after readiness checks and a successful database insert.