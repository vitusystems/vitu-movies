---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** New admin and VJ movie submissions may publish once every referenced Wasabi video object exists. Playback streams the original source through a movie-scoped HTTP byte-range endpoint; HLS conversion is not a publication requirement.

**Why:** The user replaced the earlier HLS-readiness requirement with immediate publication after upload and progressive playback, with a short forward buffer where the player supports it.

**How to apply:** Verify uploaded source objects server-side before setting `isPublished` and notifying users. Do not start or wait for transcode jobs on normal upload or edit paths. Keep the stream endpoint scoped to published movies and their exact video keys; continue using HLS routes only for compatibility with existing HLS links.