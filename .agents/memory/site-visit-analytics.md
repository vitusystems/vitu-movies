---
name: Site visit analytics
description: How the Vitu admin dashboard defines and records site visits.
---

Count one timestamp-only site visit per public browser tab session. Do not count refreshes or SPA route changes as additional visits, and exclude `/admin` and `/vj` routes. Do not store IP addresses, account identifiers, or page paths for this metric.

**Why:** The user asked for site visits without specifying a definition. A tab-session count avoids refresh inflation and internal staff traffic while minimizing collected data.

**How to apply:** Keep this definition consistent in future dashboard labels, reports, and any visit breakdowns. Do not describe the count as unique people.
