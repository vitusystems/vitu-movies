---
name: Date-only analytics keys
description: Keep calendar bucket strings intact across OpenAPI-generated Zod validation.
---

Calendar-day analytics keys identify a grouping period, not a timestamp. In OpenAPI contracts, leave these as plain strings and constrain their shape with a pattern such as `YYYY-MM-DD` rather than `format: date`.

**Why:** `format: date` is generated as `z.coerce.date()`. Parsing a date-only string converts it to a `Date`, and JSON serialization adds a time component that calendar-oriented charts may not expect.

**How to apply:** Use `format: date` for actual date values when an ISO date is intended; use a pattern-constrained string for bucket keys consumed as calendar days.