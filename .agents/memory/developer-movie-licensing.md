---
name: Developer movie licensing
description: Per-developer permissions and media delivery for the Vitu developer API.
---

Vitu developer accounts receive access only to published catalog movies explicitly licensed to that developer. The API returns movie metadata plus signed video-file URLs; video URLs are temporary and should not be treated as permanent ownership or public catalog links.

**Why:** The user specified that developers should receive Vitu catalog movies licensed to them and that the API must provide actual video files, not only metadata.

**How to apply:** Keep movie permissions per developer account, enforce them on both list and detail endpoints, and never expose unlicensed movie video URLs. Keep signed media URLs time-limited.
