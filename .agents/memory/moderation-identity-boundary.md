---
name: Moderation identity boundary
description: Why shared moderation controls apply only to Clerk-linked user records and what other identity systems require.
---

The shared account restriction middleware identifies an account through its Clerk subject. The users table also holds legacy phone-only rows and VJ/sub-admin mirror records that are not linked to a Clerk identity, so changing their moderation status alone cannot restrict their access.

**Why:** Showing effective warning, suspension, or ban controls for these rows would promise enforcement the request middleware cannot provide. VJ/sub-admin authentication uses a separate identity model.

**How to apply:** Return an enforcement-eligibility flag and reject moderation updates for unlinked rows. If VJ/sub-admin moderation is requested, build a separate status gate that resolves the VJ token to its account instead of guessing from a users-table numeric ID.