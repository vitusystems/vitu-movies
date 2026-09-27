---
name: Moderation identity boundary
description: Why shared moderation controls apply only to Clerk-linked user records and what other identity systems require.
---

The shared account restriction middleware identifies an account through its Clerk subject. The users table also holds legacy phone-only rows and VJ/sub-admin mirror records that are not linked to a Clerk identity, so changing their moderation status alone cannot restrict their access.

**Why:** Showing effective warning, suspension, or ban controls for these rows would promise enforcement the request middleware cannot provide. VJ/sub-admin authentication uses a separate identity model.

**How to apply:** Return an enforcement-eligibility flag and reject moderation updates for unlinked rows. If VJ/sub-admin moderation is requested, build a separate status gate that resolves the VJ token to its account instead of guessing from a users-table numeric ID.

For account deletion, remove a linked Clerk identity before deleting its local profile. If Clerk removal fails, preserve the local profile; if local cleanup fails afterward, retries must safely finish. Remove credentials and personal identifiers, but pseudonymize payment and watch history when those records must remain for audit or payout integrity. Deleting an unlinked VJ mirror row does not delete the separate VJ login.

**Why:** Authentication and profile data live in separate systems, while some retained history supports financial records and VJ payouts. A local-row-only delete can leave an active sign-in or misleadingly imply that a separate VJ account was removed.

**How to apply:** Any future account-erasure flow should preserve the external-identity-first ordering, retryability, explicit retention copy, and the boundary between Clerk-linked users and VJ/sub-admin accounts.