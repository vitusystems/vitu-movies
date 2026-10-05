---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** New admin and VJ movie submissions may publish once every referenced Wasabi video object exists; HLS conversion is not a publication requirement. Stream originals progressively when the client supports their container and codecs, and prepare HLS on playback failure.

**Why:** The user replaced the earlier HLS-readiness requirement with immediate publication and requested quick playback with about 10 seconds buffered ahead where supported. On Oct 5, 2026, production MKV range requests returned 206 but browser/mobile clients still rejected `video/matroska`, while older bucket-root Wasabi URLs returned 403 outside the credentialed API.

**How to apply:** Verify uploaded source objects server-side before setting `isPublished` and notifying users. Do not start or wait for transcode jobs on normal upload or edit paths. Keep initial playback wait short while targeting about 10 seconds ahead where the player supports it; web HTML video buffering remains browser-controlled. Keep progressive and transcode endpoints scoped to published movies and their exact safe video keys, including supported legacy bucket-root keys. Public polling must not restart a failed transcode repeatedly; retries belong to the explicit admin path.