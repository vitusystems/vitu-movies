---
name: Streaming publication readiness
description: Vitu's immediate, non-MP4 streaming preparation and direct MP4 playback rules.
---

**Rule:** Do not queue uploaded videos. Immediately process non-MP4 uploads into verified streaming chunks; never transcode MP4/M4V originals. Publish browser-playable MP4 movies when metadata is saved, and publish other movies once direct chunk processing succeeds. Keep failures visible and preserve uploaded originals and historical derivatives.

**Why:** The user said the queue delays processing and prevents movies appearing publicly, and explicitly narrowed processing to files that are not MP4.

**How to apply:** Start conversion directly after upload completion rather than writing a pending queue job. Use progress records only to report the active conversion; retain lease-based recovery for interrupted work. Treat MP4/M4V originals as ready, and publish a non-MP4 draft as soon as all of its chunks verify. Preserve original downloads and old playback copies.

**Operational constraint:** Active streaming conversion runs in the API process rather than a persistent queue worker.

**Why:** The user explicitly rejected queued processing because it was lagging and asked for immediate processing.

**How to apply:** Keep conversion immediate and report progress in the database. Do not reintroduce a waiting queue.

**Compatibility constraint:** Keep older upload-processing requests compatible while already-open uploader tabs still use them.

**Why:** Live clients repeatedly received 404s from removed processing routes while showing stuck progress. Updating the current frontend alone does not replace JavaScript already running in open tabs.

**How to apply:** Preserve a compatibility adapter to the immediate conversion path. Keep old jobs intact, enforce uploader ownership, and return real progress/errors.
