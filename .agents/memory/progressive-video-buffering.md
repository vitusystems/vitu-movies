---
name: Browser video compatibility
description: Choose browser-compatible video codecs without unnecessary re-encoding.
---

For browser playback copies, stream-copy only broadly compatible 8-bit H.264 4:2:0 video. Other video codecs need conversion unless support is verified across the app's clients. Use an MP4 container with AAC audio and fast-start metadata; do not assume a successful HTTP response makes an uploaded container playable.

**Why:** Copying compatible video avoids expensive and lossy re-encoding. Production MKV sources returned successful HTTP byte ranges while browsers rejected their container. The user approved MP4 compatibility copies rather than restoring HLS processing.

**How to apply:** Check container, video pixel format, and audio codec together. Verify both the stored response and decoding, not just the MIME header or range status.

The platform's automated Chromium browser reported no H.264/AAC support during verification, so its demuxer rejection alone is not evidence that a valid MP4 is broken. Check browser codec support before changing an otherwise verified file.

**Why:** The same stored MP4 decoded correctly with FFmpeg, while the test browser returned empty support for H.264 and AAC.

**How to apply:** Distinguish test-environment codec limitations from application failures, and disclose unverified browser behavior instead of claiming a successful browser test.