---
name: Streaming publication readiness
description: Vitu's direct playback and publication rules for original Wasabi movie uploads.
---

**Rule:** Keep original Wasabi uploads as the canonical source. Browser and iPhone playback use fresh inline-signed MP4 URLs; only a detected native TV client may request on-demand HLS segments. Never create MP4 playback copies or prepare HLS for ordinary browser/mobile requests.

**Why:** The user changed the earlier no-conversion requirement specifically to get a bounded buffer on TVs, while explicitly keeping browsers on MP4 and asking iPhone playback to remain available without the Play Store gate.

**How to apply:** Verify original objects during publishing without waiting for derivatives. Default movie-detail requests return signed original MP4 URLs; only the native TV player sends the explicit TV playback mode that queues HLS preparation. Keep iPhone/web players on inline MP4 with custom controls and never show them the Android-only install gate.

Direct MP4's post-start forward buffering remains browser-managed and cannot be capped portably through HTML video. TV playback uses short HLS segments with the native player configured for a 10-second preferred forward buffer.
