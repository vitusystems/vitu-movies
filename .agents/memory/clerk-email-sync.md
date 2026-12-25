---
name: Clerk email synchronization
description: Keep Vitu's local user email aligned with the authenticated Clerk account.
---

When a local user has no email, fetch their Clerk profile server-side and store only the primary email or another verified email. The admin user list should repair existing blank local emails from Clerk, and authenticated user provisioning should do the same.

**Why:** A delayed browser profile update can fail silently after a local account row is created, leaving a signed-in user without an email in the production database.

**How to apply:** Treat Clerk as the authoritative email source. Keep repair conditional on the local email still being blank, and let profile lookup failures leave the account accessible while logging a recoverable warning.
