import app from "./app";
import { logger } from "./lib/logger";
import { resumePendingTranscodes } from "./lib/media-transcode";
import { startPaymentExpiryScheduler } from "./routes/payments";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  startPaymentExpiryScheduler();
  void resumePendingTranscodes().catch((error) =>
    logger.error({ err: error }, "Could not resume pending video processing"),
  );
  const transcodeRecoveryTimer = setInterval(() => {
    void resumePendingTranscodes().catch((error) =>
      logger.error({ err: error }, "Could not resume pending video processing"),
    );
  }, 30_000);
  transcodeRecoveryTimer.unref();
  logger.info({ port }, "Server listening");
});
