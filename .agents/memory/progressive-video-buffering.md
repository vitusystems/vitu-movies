---
name: HLS codec compatibility
description: Preserve browser HLS playback while avoiding unnecessary video re-encoding.
---

For web HLS playback, stream-copy only broadly compatible H.264 4:2:0 video. Other codecs should be transcoded unless support is verified across the app's playback clients. Use progressive originals only when their container and codecs are supported; keep HLS as the compatibility fallback.

**Why:** HLS remuxing avoids expensive video encoding for common uploads, but unsupported codecs can fail in browser players such as hls.js. Production MKV files also showed successful HTTP byte ranges while browsers rejected the Matroska container.

**How to apply:** Before expanding stream-copy eligibility, verify the codec on web and mobile clients and confirm generated playlists and segments still play correctly.