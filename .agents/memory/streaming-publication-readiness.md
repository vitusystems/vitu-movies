---
name: Streaming publication readiness
description: Vitu's approved MP4 compatibility-copy and publication rules.
---

**Rule:** The user approved one-time browser-compatible MP4 playback copies. Keep uploaded originals unchanged, and keep existing HLS objects and historical jobs intact. Do not restart HLS/chunk processing. Players should attempt autoplay without visible loading or playback-error overlays, retaining a 10-second forward buffer where supported.

**Why:** Original-only playback failed for production MKV uploads despite successful byte-range responses. The user chose MP4 copies to restore browser playback without changing uploaded originals or using HLS chunks.

**How to apply:** Store compatible derivatives separately, use stable copy URLs for playback, and retain originals for original-file downloads. New movies and series should not become public until every required playback copy is ready. Compatibility preparation must remain isolated from preserved historical HLS jobs.

**Operational constraint:** Long-film MP4 preparation requires an always-running worker. Autoscale can stop background work when idle; persisted jobs and leases allow recovery but do not guarantee uninterrupted completion.

**Why:** The current publishing type was Autoscale when the compatibility pipeline was introduced, and Replit documentation confirms idle deployments can scale to zero.

**How to apply:** Recommend an always-running deployment or worker for production preparation; do not silently change the deployment type or imply Autoscale guarantees completion.