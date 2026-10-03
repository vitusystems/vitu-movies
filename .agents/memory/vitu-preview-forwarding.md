---
name: Vitu preview forwarding
description: Intermittent web preview readiness failures despite a healthy Vite startup.
---

For Vitu's managed web artifact, Vite can report that it is ready on the configured host and port while the workflow health check or preview proxy returns 502. The same artifact routing configuration has both succeeded and failed across restarts.

**Why:** This happened on 2026-10-03 with the Vite host, configured port, and artifact port mapping aligned. Repeated restarts were not a reliable fix, so the failure appeared to be in preview forwarding rather than the application code.

**How to apply:** Check startup logs, the configured port and bind host, and the proxied HTTP response before changing code. Do not bypass managed artifact routing or keep retrying after repeated readiness failures; report the forwarding issue.