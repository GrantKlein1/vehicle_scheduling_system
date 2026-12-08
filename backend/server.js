import { apiRouter, vehicleSchedulingRouter } from "./app/routes/index.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import db from "./app/models/index.js";
import logger from "./app/config/logger.js";
import { refreshDriverStatuses } from "./app/controllers/driver.controller.js";
import { refreshReservationStatuses } from "./app/services/reservationQueries.js";

const shouldAlterSchema =
  process.env.SEQUELIZE_SYNC_ALTER === "true" ||
  process.env.SEQUELIZE_SYNC_ALTER === "1" ||
  (process.env.NODE_ENV === "development" && process.env.SEQUELIZE_SYNC_ALTER !== "false");

const syncOptions = shouldAlterSchema ? { alter: true } : {};

if (process.env.NODE_ENV !== "test") {
  db.sequelize
    .sync(syncOptions)
    .then(async () => {
      await db.prepareAdminTypes();
      await db.backfillVehicleStatuses();
      await db.backfillServiceRequestColumns();
      await refreshDriverStatuses();
      await refreshReservationStatuses();
      if (syncOptions.alter) {
        logger.info("Database sync completed with alter: true.");
      }
    })
    .catch((err) => {
      logger.error(`Database sync failed: ${err.message}`);
      process.exit(1);
    });
}

const app = express();

app.use(morgan("combined", { stream: logger.stream }));

app.use(
  cors({
    origin: "http://localhost:8082",
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", apiRouter);
app.use("/vehicleScheduling", vehicleSchedulingRouter);
// Team 4 Apache rule keeps the prefix:
// ProxyPass /vehicle-t4 http://localhost:3024/vehicle-t4
// apiRouter is first so /vehicle-t4/assistant is handled before vehicleSchedulingRouter.
// That router mounts reservation routes, whose session authenticate would reject a tool token.
app.use("/vehicle-t4", apiRouter);
app.use("/vehicle-t4", vehicleSchedulingRouter);

// Apache on the server proxies to 3024, and deploy plus the systemd unit set PORT.
// Local `npm run dev` does not, and the Vite app calls http://localhost:3200.
const PORT = process.env.PORT || 3200;

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    logger.info(`Speckit App API running on port ${PORT}`);
  });
}

export { logger };
export default app;
