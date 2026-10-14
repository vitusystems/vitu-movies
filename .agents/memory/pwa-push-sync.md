---
name: PWA push subscription recovery
description: Push notification recovery behavior for the installed Vitu PWA and PWABuilder Android wrapper.
---

An installed PWA/TWA can retain its browser push permission and subscription across an app update even when the backend's subscription record is missing or the server VAPID key has changed.

**Why:** Push sends can be accepted for other subscribers while an updated wrapper silently stops receiving notifications; local permission alone does not prove the server has a current endpoint.

**How to apply:** On installed-app startup, re-register an existing browser subscription with the backend. Compare its application-server key with the current VAPID public key and replace it when they differ. Make failed recovery visible and actionable.
