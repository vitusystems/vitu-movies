---
name: Casting platform support
description: Vitu's browser and native casting paths and native-build limitation.
---

**Rule:** Use the browser's remote playback and Safari AirPlay APIs in Vitu web. In the Expo app, use Expo Video's iOS AirPlay picker and Google Cast SDK sender controls for Chromecast. Keep Chromecast controls out of native TV screens unless that platform is explicitly requested.

**Why:** The project has separate web, mobile, and native TV playback targets. Native Google Cast requires custom native code and is unavailable in Expo Go; Expo Video already supplies AirPlay support.

**How to apply:** For native casting changes, update the Expo config plugin and verify Android/iOS bundles, but do not claim device discovery works without a custom native build and a physical receiver test.
