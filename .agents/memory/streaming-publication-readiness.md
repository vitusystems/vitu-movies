---
name: Streaming publication readiness
description: Vitu's direct playback and publication rules for original Wasabi movie uploads.
---

**Rule:** Use each original Wasabi video object as the movie's only playback source. Do not create HLS chunks or MP4 copies, and do not enqueue conversion jobs. Publish movies after confirming their original source objects exist. Return fresh inline signed playback URLs from movie API responses instead of storing expiring links in movie metadata.

**Why:** The user said conversion delays prevent movies from appearing publicly and then explicitly requested no conversion, with originals uploaded to Wasabi and signed URLs exposed to the public app.

**How to apply:** Complete the Wasabi upload, verify the source object, then publish the movie metadata without waiting for derivatives. Player URLs should point to the original object through a signed inline URL. Keep any retired conversion endpoint disabled; do not restore background or immediate transcode behavior.
