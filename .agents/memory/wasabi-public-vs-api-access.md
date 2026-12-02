---
name: Wasabi public vs. server access
description: Distinguishes public object URL failures from server-side Wasabi access.
---

A direct public Wasabi URL can return 403 while the server, using configured S3 credentials, can still read and transcode the object.

For legacy movie objects stored at the bucket root, use the movie-scoped credentialed API proxy for byte-range playback and transcoding; do not expose the private Wasabi URL as a client fallback.

Movie poster delivery must use a credentialed API proxy; the configured bucket denies anonymous image GET requests even when uploads were signed with `public-read`.

**Why:** Existing video backfill and image checks succeeded through the credentialed S3 API while direct public URLs returned 403. The app now streams poster objects through the API instead of exposing unusable Wasabi URLs.

Browser uploads also need bucket CORS rules matching the frontend origin, allowing `PUT`, and accepting the signed `Content-Type`. A mismatch can surface as a generic XHR network error even when the network is stable.

**Why:** This bucket initially allowed only `GET`/`HEAD` and had a malformed allowed-header entry; after correcting the rules, preflight requests and a signed upload succeeded.

On Oct 4, 2026, production preflight checks returned 200 for `https://movies.vitusystems.com` and `https://vitu-movies.replit.app`, allowing `PUT` and exposing `ETag`. This confirms those origins and headers at the time checked, not that a large transfer or multipart completion succeeded.

**Why:** The recent upload failures had no corresponding transcode request, while the direct browser PUT result was not logged. A passing preflight rules out a CORS-origin mismatch for the tested origins but does not identify the actual transfer failure.

**How to apply:** For app poster and legacy-video delivery, keep Wasabi reads on the credentialed API path rather than widening bucket-wide public access. Validate the exact published movie key before proxying it. For browser uploads, inspect the bucket CORS rule and test an `OPTIONS` preflight for each frontend origin; multipart completion also depends on `ETag` being exposed.

For authenticated image uploads from changing preview origins, prefer the same-origin API upload route instead of relying on bucket CORS. Keep large video uploads on their existing signed direct-to-Wasabi path.

**Why:** A successful presign request does not confirm that a browser can PUT from a dynamic preview origin, and the Wasabi transfer itself is not visible in API logs.

**How to apply:** Use the API route for bounded image files that benefit from reliable preview uploads; reserve direct signed or multipart transfers for large media.

Production browser video uploads use 8 MiB multipart chunks with at most two parts in flight. Completion accepts both the current chunk layout and the previous 32 MiB layout during deployment transitions.

**Why:** Production telemetry showed multipart sessions and part URLs succeeding without any completions, while a live Wasabi preflight passed. Smaller chunks and lower concurrency reduce the size and memory pressure of each direct-browser transfer; accepting the old layout avoids breaking uploads already in flight during a deployment.

**How to apply:** Keep non-final chunks at least 5 MiB and keep upload initiation and completion sizing compatible.