---
name: Clerk mobile authentication
description: Cross-platform Clerk session behavior for the Vitu mobile app
---

Vitu mobile authentication uses the same Clerk tenant as the website, but native apps do not share browser cookies. The mobile app persists its Clerk session in the native token cache, sends bearer tokens to the API, and syncs the authenticated Clerk identity through the existing `/api/users/me` bridge.

**Why:** A website account can be reused in the app without creating a second Vitu identity, while native app launches can restore the session securely.

**How to apply:** Keep mobile auth transport token-based and keep the local Vitu user record keyed by Clerk user ID; do not reintroduce phone-only local sign-in or browser-cookie assumptions.