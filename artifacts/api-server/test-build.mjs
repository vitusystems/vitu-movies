import { createRequire } from "node:module";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";

globalThis.require = createRequire(import.meta.url);

const artifactDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(artifactDir, "dist/payments-analytics-tests");

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
await build({
  entryPoints: {
    "payments-analytics.test": path.resolve(artifactDir, "test/payments-analytics.test.ts"),
    "admin-analytics.test": path.resolve(artifactDir, "test/admin-analytics.test.ts"),
    "subscription-entitlements.test": path.resolve(artifactDir, "test/subscription-entitlements.test.ts"),
    "related-movies.test": path.resolve(artifactDir, "test/related-movies.test.ts"),
    "payment-expiry.test": path.resolve(artifactDir, "test/payment-expiry.test.ts"),
    "moderation-access.test": path.resolve(artifactDir, "test/moderation-access.test.ts"),
    "admin-user-response.test": path.resolve(artifactDir, "test/admin-user-response.test.ts"),
    "stored-video-key.test": path.resolve(artifactDir, "test/stored-video-key.test.ts"),
    "vj-earnings.test": path.resolve(artifactDir, "test/vj-earnings.test.ts"),
    "admin-disbursement-ledger.test": path.resolve(artifactDir, "test/admin-disbursement-ledger.test.ts"),
    "clear-copy-movies.test": path.resolve(artifactDir, "test/clear-copy-movies.test.ts"),
    "whatsapp-movie-message.test": path.resolve(artifactDir, "test/whatsapp-movie-message.test.ts"),
    "movie-description-preview.test": path.resolve(artifactDir, "test/movie-description-preview.test.ts"),
    "mp4-playback.test": path.resolve(artifactDir, "test/mp4-playback.test.ts"),
    "mp4-runner-shutdown.test": path.resolve(artifactDir, "test/mp4-runner-shutdown.test.ts"),
    "mp4-management.test": path.resolve(artifactDir, "test/mp4-management.test.ts"),
    "playback-fixture": path.resolve(artifactDir, "test/playback-fixture.ts"),
    "streaming-playback.test": path.resolve(artifactDir, "test/streaming-playback.test.ts"),
    "streaming-fixture": path.resolve(artifactDir, "test/streaming-fixture.ts"),
  },
  outdir: outputDir,
  platform: "node",
  bundle: true,
  format: "esm",
  outExtension: { ".js": ".mjs" },
  logLevel: "info",
  external: [
    "*.node",
    "nodemailer",
    "@aws-sdk/*",
    "pg-native",
  ],
  plugins: [esbuildPluginPino({ transports: ["pino-pretty"] })],
  banner: {
    js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
    `,
  },
});
