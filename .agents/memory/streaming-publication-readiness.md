---
name: Streaming publication readiness
description: Vitu's direct playback and publication rules for original Wasabi movie uploads.
---

**Rule:** Use each original Wasabi video object as the movie's only playback source. Do not create HLS chunks or MP4 copies, and do not enqueue conversion jobs. Publish movies after confirming their original source objects exist. Return fresh inline signed playback URLs from movie API responses instead of storing expiring links in movie metadata.

**Why:** The user said conversion delays prevent movies from appearing publicly and then explicitly requested no conversion, with originals uploaded to Wasabi and signed URLs exposed to the public app.

**How to apply:** Complete the Wasabi upload, verify the source object, then publish the movie metadata without waiting for derivatives. Player URLs should point to the original object through a signed inline URL. Keep any retired conversion endpoint disabled; do not restore background or immediate transcode behavior.

For direct MP4 playback, set the video element to preload metadata so the browser does not fetch the whole file before playback starts. Once playback begins, the browser controls its own forward buffer; HTML video does not provide a portable exact 10-second cap. HLS.js can cap its managed buffer, but native HLS and direct MP4 remain browser-managed.

**Why:** The user wants a short playback buffer without returning to generated HLS or MP4 derivatives.

**How to apply:** Reduce unnecessary pre-play loading without claiming an exact native-MP4 buffer limit. Do not add segmented derivatives or a media-source pipeline solely to force that limit unless the user explicitly changes the direct-original playback requirement.
