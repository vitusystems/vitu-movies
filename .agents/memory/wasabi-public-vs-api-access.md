---
name: Wasabi public vs. server access
description: Distinguishes public object URL failures from server-side Wasabi access.
---

A direct public Wasabi URL can return 403 while the server, using configured S3 credentials, can still read and transcode the object.

**Why:** The existing-video backfill successfully read and converted all current sources through the credentialed S3 API despite an earlier public-URL 403.

Browser uploads also need bucket CORS rules matching the frontend origin, allowing `PUT`, and accepting the signed `Content-Type`. A mismatch can surface as a generic XHR network error even when the network is stable.

**Why:** This bucket allowed only `GET`/`HEAD` and had a malformed allowed-header entry; after correcting the rules, preflight requests and a signed upload succeeded.

**How to apply:** When a public media URL fails, verify `headObject`/`getObject` through the configured server client. For browser uploads, inspect the bucket CORS rule and test an `OPTIONS` preflight for each frontend origin before treating XHR's network error as connectivity loss.