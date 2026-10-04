---
name: Wasabi public vs. server access
description: Distinguishes public object URL failures from server-side Wasabi access.
---

A direct public Wasabi URL can return 403 while the server, using configured S3 credentials, can still read and transcode the object.

Movie poster delivery must use a credentialed API proxy; the configured bucket denies anonymous image GET requests even when uploads were signed with `public-read`.

**Why:** Existing video backfill and image checks succeeded through the credentialed S3 API while direct public URLs returned 403. The app now streams poster objects through the API instead of exposing unusable Wasabi URLs.

Browser uploads also need bucket CORS rules matching the frontend origin, allowing `PUT`, and accepting the signed `Content-Type`. A mismatch can surface as a generic XHR network error even when the network is stable.

**Why:** This bucket initially allowed only `GET`/`HEAD` and had a malformed allowed-header entry; after correcting the rules, preflight requests and a signed upload succeeded.

On Oct 4, 2026, production preflight checks returned 200 for `https://movies.vitusystems.com` and `https://vitu-movies.replit.app`, allowing `PUT` and exposing `ETag`. This confirms those origins and headers at the time checked, not that a large transfer or multipart completion succeeded.

**Why:** The recent upload failures had no corresponding transcode request, while the direct browser PUT result was not logged. A passing preflight rules out a CORS-origin mismatch for the tested origins but does not identify the actual transfer failure.

**How to apply:** For app poster display, keep Wasabi reads on the credentialed API path rather than widening bucket-wide public access. For browser uploads, inspect the bucket CORS rule and test an `OPTIONS` preflight for each frontend origin; multipart completion also depends on `ETag` being exposed.