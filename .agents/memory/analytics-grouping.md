---
name: Drizzle analytics grouping
description: PostgreSQL grouping behavior when a Drizzle query repeats a dynamic date-trunc interval.
---

For analytics buckets selected from a fixed allowlist, keep the bucket interval SQL literal identical across SELECT, GROUP BY, and ORDER BY instead of binding the interval separately at each occurrence.

**Why:** Drizzle can emit a distinct placeholder for each repeated interpolation, so PostgreSQL sees expressions such as `date_trunc($1, created_at)` and `date_trunc($5, created_at)` as different grouping expressions even when both parameters are `"day"`.

**How to apply:** Use a fixed, validated interval literal or restructure the query around a stable derived bucket. Never interpolate free-form user input into SQL; bind ordinary values such as dates and statuses.