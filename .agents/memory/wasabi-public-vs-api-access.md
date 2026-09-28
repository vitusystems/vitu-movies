---
name: Wasabi public vs. server access
description: Distinguishes public object URL failures from server-side Wasabi access.
---

A direct public Wasabi URL can return 403 while the server, using configured S3 credentials, can still read and transcode the object.

**Why:** The existing-video backfill successfully read and converted all current sources through the credentialed S3 API despite an earlier public-URL 403.

**How to apply:** When a public media URL fails, verify `headObject`/`getObject` through the configured server client before concluding that the bucket credentials or source objects are inaccessible.