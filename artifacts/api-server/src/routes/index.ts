import { Router, type IRouter } from "express";
import healthRouter from "./health";
import moviesRouter from "./movies";
import subscriptionsRouter from "./subscriptions";
import usersRouter from "./users";
import adminRouter from "./admin";
import paymentsRouter from "./payments";
import announcementsRouter from "./announcements";
import pushRouter from "./push";
import commentsRouter from "./comments";
import likesRouter from "./likes";
import settingsRouter from "./settings";
import uploadsRouter from "./uploads";
import twoFactorRouter from "./two-factor";
import subAdminsRouter from "./sub-admins";
import withdrawalsRouter from "./withdrawals";
import mediaRouter from "./media";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/movies", moviesRouter);
router.use("/subscriptions", subscriptionsRouter);
router.use("/users", usersRouter);
router.use("/admin", adminRouter);
router.use("/payments", paymentsRouter);
router.use("/announcements", announcementsRouter);
router.use("/push", pushRouter);
router.use("/comments", commentsRouter);
router.use("/likes", likesRouter);
router.use("/settings", settingsRouter);
router.use("/uploads", uploadsRouter);
router.use("/media", mediaRouter);
router.use("/two-factor", twoFactorRouter);
router.use("/sub-admins", subAdminsRouter);
router.use("/withdrawals", withdrawalsRouter);

export default router;
