---
name: Playback resume and offline progress
description: Vitu's scope for saving playback positions and presenting offline-download progress.
---

Playback positions are stored locally per signed-in profile and device, separately for each movie and series episode. Do not imply that resume positions sync across devices. Web offline playback uses files in a user-selected device folder where the browser supports persistent folder access; otherwise users pick saved files for the current session. Do not keep a second browser copy or imply that the web file list persists on unsupported browsers.

**Why:** The user chose device-folder-only web downloads to avoid storing another copy in browser storage.

**How to apply:** Preserve the local per-profile/per-media scope when extending resume. Use the device folder for web playback where browser permissions allow it, and a file picker fallback where they do not.