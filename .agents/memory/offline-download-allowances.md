---
name: Offline download allowances
description: Vitu's product rules for offline download quotas and lifetime Developer API access.
---

Count one unique movie or series title per active pass; downloading multiple episodes from the same series counts as one title. Admin-granted passes allow 2 titles, purchased 3-day passes 10, 1-week and 3-week passes 20, and 1-month, 1-year, and lifetime passes are unlimited. A 4-hour or 1-day pass does not include downloads. Renewing or extending an active pass does not reset the allowance; reset only after the current pass expires. A lifetime pass includes 90 days of Developer API access.

**Why:** The user specified these limits and reset rules for Vitu.

**How to apply:** Enforce quotas on the server and show the remaining title count in the mobile client. Treat manual admin grants separately from purchases; referral rewards are not admin grants.
