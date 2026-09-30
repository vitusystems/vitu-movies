---
name: Smart-TV browser support
description: Scope and validation expectations for the Vitu television experience.
---

Keep Vitu TV support browser-based in the existing web app; do not expand it into native TV-app packaging unless requested. Preserve automatic device detection plus a persistent manual override, since TV browser identifiers are inconsistent.

**Why:** The requested scope was making the Vitu web app usable from smart-TV browsers, and the override lets users test or enable TV navigation when automatic detection misses a device.

**How to apply:** When extending the TV experience, keep normal browser behavior unchanged when TV mode is off. Treat physical-device and codec validation as a separate check; browser simulation alone does not establish support on every TV model.