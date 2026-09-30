---
name: Smart-TV native targets
description: Platform-specific scope and validation expectations for Vitu's native TV app.
---

Treat Vitu's native TV app as a platform-specific deliverable, not as a browser-mode enhancement. An existing Expo mobile app may provide a path for Android/Google TV; Samsung Tizen, LG webOS, and Roku use separate native stacks.

**Why:** The user clarified that the TV experience must be native. Each major TV ecosystem has distinct packaging, remote-focus, playback, and review requirements, so a single generic implementation would overpromise compatibility.

**How to apply:** Confirm the first target platform before implementation. Keep TV controls out of the web header, and validate remote navigation and codecs on the selected physical TV platform before claiming support.