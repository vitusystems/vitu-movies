---
name: Progressive video buffering
description: Why MP4 playback tuning is best-effort and when to move to HLS or DASH.
---

For Wasabi-hosted progressive MP4 playback, browsers control buffering based on the network and media stack. `preload="metadata"` avoids eager whole-file loading but cannot guarantee exact startup or forward-buffer durations. Expo player buffer options can express targets, but device and platform behavior still varies.

**Why:** Vitu needs faster starts without introducing a media transcoding and segmented-storage pipeline just to tune playback.

**How to apply:** Keep progressive-MP4 buffering claims approximate. If strict startup and ahead-buffer guarantees become a requirement, add HLS/DASH segmentation and playback while preserving the original MP4 download path.