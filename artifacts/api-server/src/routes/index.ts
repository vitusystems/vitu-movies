import { Router, type IRouter } from "express";
import healthRouter from "./health";
import moviesRouter from "./movies";
import subscriptionsRouter from "./subscriptions";
import usersRouter from "./users";
import adminRouter from "./admin";
import paymentsRouter from "./payments";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/movies", moviesRouter);
router.use("/subscriptions", subscriptionsRouter);
router.use("/users", usersRouter);
router.use("/admin", adminRouter);
router.use("/payments", paymentsRouter);

export default router;
