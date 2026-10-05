import app from "./app";
import { logger } from "./lib/logger";
import { startPaymentExpiryScheduler } from "./routes/payments";
import { startMp4PlaybackWorker, stopMp4PlaybackWorker } from "./lib/mp4-worker";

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

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  startPaymentExpiryScheduler();
  startMp4PlaybackWorker();
  logger.info({ port }, "Server listening");
});

const shutdown = () => {
  server.close();
  void stopMp4PlaybackWorker().finally(() => process.exit(0));
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
