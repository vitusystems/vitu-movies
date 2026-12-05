import app from "./app";
import { logger } from "./lib/logger";
import { startStreamingPlaybackWorker, stopStreamingPlaybackWorker } from "./lib/mp4-worker";
import { startPaymentExpiryScheduler, startSubscriptionExpiryScheduler } from "./routes/payments";
import { restoreWhatsAppConnection, stopWhatsAppConnection } from "./lib/whatsapp-session";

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
  startSubscriptionExpiryScheduler();
  startStreamingPlaybackWorker();
  void restoreWhatsAppConnection().catch((err) => {
    logger.error({ err }, "Could not restore WhatsApp sender");
  });
  logger.info({ port }, "Server listening");
});

const shutdown = () => {
  void Promise.all([stopStreamingPlaybackWorker(), stopWhatsAppConnection()]).finally(() => {
    server.close(() => process.exit(0));
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
