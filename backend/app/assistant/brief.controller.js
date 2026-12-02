import { Op } from "sequelize";
import logger from "../config/logger.js";
import db from "../models/index.js";
import { reservationScopeWhere, vehicleDisplayName } from "../services/reservationQueries.js";

const MAX_ROWS = 8;
const WINDOW_MS = 24 * 60 * 60 * 1000;

function logOutcome(req, status) {
  logger.info(`assistant brief userId=${req.user?.id} role=${req.user?.role} status=${status}`);
}

function toIso(value) {
  if (value == null) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function upcomingItem(reservation) {
  return {
    id: reservation.id,
    vehicleName: reservation.vehicleName,
    destinationName: reservation.destinationName,
    start: toIso(reservation.start),
  };
}

async function maintenanceBrief() {
  const vehicles = await db.vehicle.findAll({
    where: { status: { [Op.in]: ["in_repair", "out_of_service"] } },
    order: [
      ["make", "ASC"],
      ["model", "ASC"],
      ["id", "ASC"],
    ],
    limit: MAX_ROWS,
  });
  return {
    repair: vehicles.map((vehicle) => ({
      name: vehicleDisplayName(vehicle),
      status: vehicle.status,
    })),
  };
}

async function reservationBrief(user) {
  const scope = reservationScopeWhere(user);
  const now = new Date();
  const windowEnd = new Date(now.getTime() + WINDOW_MS);

  const pendingCount = await db.reservation.count({
    where: { ...scope, status: "pending" },
  });

  const upcomingRows = await db.reservation.findAll({
    where: {
      ...scope,
      status: { [Op.in]: ["pending", "approved"] },
      start: {
        [Op.gte]: now,
        [Op.lt]: windowEnd,
      },
    },
    order: [
      ["start", "ASC"],
      ["id", "ASC"],
    ],
    limit: MAX_ROWS,
  });

  return {
    pendingCount,
    upcoming: upcomingRows.map(upcomingItem),
  };
}

export async function deskBrief(req, res) {
  try {
    if (req.user?.role === "maintenance") {
      const body = await maintenanceBrief();
      logOutcome(req, 200);
      return res.status(200).json(body);
    }

    const scope = reservationScopeWhere(req.user);
    if (!scope) {
      logOutcome(req, 403);
      return res.status(403).json({ message: "You do not have access to this information." });
    }

    const body = await reservationBrief(req.user);
    logOutcome(req, 200);
    return res.status(200).json(body);
  } catch {
    logOutcome(req, 500);
    return res.status(500).json({ message: "The assistant could not answer right now. Please try again." });
  }
}