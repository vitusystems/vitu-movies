---
name: Playback resume and offline progress
description: Vitu's scope for saving playback positions and presenting offline-download progress.
---

Playback positions are stored locally per signed-in profile and device, separately for each movie and series episode. Do not imply that resume positions sync across devices. Offline-download progress belongs in the mobile player because the mobile app manages saved downloads; web downloads are handed to the browser and have no equivalent app-managed progress signal.

**Why:** This keeps resume behavior private to the current profile/device and avoids showing fabricated progress for browser-managed downloads.

**How to apply:** Preserve the local per-profile/per-media scope when extending resume. Revisit the platform limit only if Vitu adds a real web offline-download manager or explicitly requests cross-device sync.