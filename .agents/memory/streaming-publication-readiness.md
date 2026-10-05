---
name: Streaming publication readiness
description: Vitu's publication rule for uploaded movies and series.
---

**Rule:** Queue compatible HLS preparation in the background as soon as an admin or VJ video upload is verified complete; never delay upload completion or publication while it runs. Also queue preparation when a new movie references an already-stored source or an admin changes a source. Keep progressive byte-range playback for compatible originals, with HLS as the compatibility path and about 10 seconds buffered where supported.

**Why:** The user chose background preparation with publication allowed before it finishes, so viewers may open a title while its first HLS job is still running. Production MKV range requests returned 206 but browser/mobile clients still rejected `video/matroska`, while older bucket-root Wasabi URLs returned 403 outside the credentialed API.

**How to apply:** Verify source objects before publication, then enqueue HLS without awaiting it. Avoid queuing on metadata-only edits. Resume only persisted pending/expired jobs at startup; do not launch an unbounded library-wide backfill. Keep the public playback route scoped to published movies and exact safe source keys; public polling must not repeatedly restart failed jobs. Existing already-published sources need a deliberate backfill. Playback must stream byte ranges or HLS segments, not download the whole source for each viewer.