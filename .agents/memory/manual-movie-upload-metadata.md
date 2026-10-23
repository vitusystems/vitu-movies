---
name: Manual movie upload metadata
description: Vitu's decision to keep movie upload metadata manual rather than ID-based.
---

Movie uploads use manually entered movie details. The admin and VJ upload forms should not expose Movie ID or metadata lookup controls. Require the manual metadata fields, except Streaming details, which is not collected during upload.

**Why:** the user asked to remove the Movie ID workflow and return to manual upload of movie details.

**How to apply:** when changing Vitu upload forms or create routes, keep metadata entry manual and validate the required fields before saving, but do not require or collect Streaming details. Preserve existing stored metadata unless the user explicitly asks to delete it.
