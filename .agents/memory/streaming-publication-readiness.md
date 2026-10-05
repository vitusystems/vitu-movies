---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** Play the verified uploaded video source directly; do not queue or run HLS/transcode chunk processing. Keep uploaded originals, existing HLS objects, and historical job records intact. Players autoplay once the source is playable and do not show “Preparing your movie.” Keep a 10-second forward buffer where the player supports it.

**Why:** The user asked to load videos in their uploaded form and retain the 10-second buffer, rather than processing source files into chunks. Direct playback may not support every uploaded container or codec.

**How to apply:** Keep multipart uploads and the published-movie range proxy. Do not reintroduce processing triggers, retry routes, startup recovery, or player transcode fallbacks. Leave stored objects and legacy job rows untouched; direct-only playback can fail on browsers/devices that do not support a source's format.