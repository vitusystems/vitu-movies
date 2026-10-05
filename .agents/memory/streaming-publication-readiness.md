---
name: Streaming publication readiness
description: Vitu's latest streaming-chunk, original-file preservation and publication rules.
---

**Rule:** The user wants streaming chunks processed immediately after upload, real progress to 100%, visible failures for admins/VJs, and publication only after preparation succeeds. Leave CDN setup aside. Keep original uploads, existing MP4 copies and historical HLS objects/jobs intact.

**Why:** The user explicitly changed direction again: "leave cdn" and "fix the streaming chunks processing". This supersedes their earlier no-HLS and CDN requests.

**How to apply:** Store new streaming derivatives separately from originals and historical jobs. Verify all referenced chunks before exposing a completed playlist or publishing a movie/series. Preserve existing compatible playback for older titles and original-file downloads. Players should attempt autoplay without loading/error overlays, retaining the supported 10-second forward buffer.

**Operational constraint:** Long-film streaming/MP4 preparation requires an always-running worker. Autoscale can stop background work when idle; persisted jobs and leases allow recovery but do not guarantee uninterrupted completion.

**Why:** Publishing metadata was Autoscale when checked on 2026-10-05, and Replit documentation confirms idle deployments can scale to zero.

**How to apply:** Recommend an always-running deployment or worker for production preparation; do not silently change the deployment type or imply Autoscale guarantees completion.

**Compatibility constraint:** Keep older upload-processing requests compatible while already-open uploader tabs still use them.

**Why:** Live clients repeatedly received 404s from removed processing routes while showing stuck progress. Updating the current frontend alone does not replace JavaScript already running in open tabs.

**How to apply:** Preserve a compatibility adapter to the current queue rather than deleting old processing routes immediately. Keep old jobs intact, enforce uploader ownership, and return real progress/errors.
