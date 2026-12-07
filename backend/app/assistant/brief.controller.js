import { Op } from "sequelize";
import { isAnyAdmin, isAreaAdmin } from "../authorization/roles.js";
import logger from "../config/logger.js";
import db from "../models/index.js";
import {
  refreshReservationStatuses,
  reservationScopeWhere,
  vehicleDisplayName,
} from "../services/reservationQueries.js";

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
  const [vehicles, openServiceRequestCount] = await Promise.all([
    db.vehicle.findAll({
      where: { status: { [Op.in]: ["in_repair", "out_of_service"] } },
      order: [
        ["make", "ASC"],
        ["model", "ASC"],
        ["id", "ASC"],
      ],
      limit: MAX_ROWS,
    }),
    db.serviceRequest.count({ where: { status: "open" } }),
  ]);
  return {
    repair: vehicles.map((vehicle) => ({
      name: vehicleDisplayName(vehicle),
      status: vehicle.status,
    })),
    openServiceRequestCount,
  };
}

async function reservationBrief(user) {
  await refreshReservationStatuses();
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

  const body = {
    pendingCount,
    upcoming: upcomingRows.map(upcomingItem),
  };

  if (isAnyAdmin(user)) {
    const vehicleWhere = isAreaAdmin(user) ? { areaAssigned: user.areaName } : {};
    body.openServiceRequestCount = await db.serviceRequest.count({
      where: { status: "open" },
      include: [
        {
          model: db.vehicle,
          as: "vehicle",
          attributes: [],
          ...(Object.keys(vehicleWhere).length > 0 ? { where: vehicleWhere, required: true } : {}),
        },
      ],
    });
  }

  return body;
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