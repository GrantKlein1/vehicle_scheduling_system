import { Op } from "sequelize";
import db from "../models/index.js";
import logger from "../config/logger.js";
import { isSystemAdmin } from "../authorization/roles.js";
import { dispatchReservationEmail } from "../services/reservationEmail.js";
import { validateReservationInput, vehicleDisplayName } from "../services/reservationQueries.js";

export async function createReservation(req, res) {
  try {
    const validated = await validateReservationInput(req.body);
    if (validated.error) {
      return res.status(validated.error.status).json({ message: validated.error.message });
    }

    const {
      vehicle,
      startDate,
      endDate,
      destinationName: finalDestination,
      areaName: finalAreaName,
      passengers: storedPassengers,
      purpose: storedPurpose,
      driverName: storedDriverName,
      driverEmail: storedDriverEmail,
      notes: storedNotes,
    } = validated.value;
    const vehicleName = vehicleDisplayName(vehicle);

    const reservation = await db.reservation.create({
      requestorId: req.user.id,
      status: "pending",
      vehicleId: vehicle.id,
      vehicleName,
      destinationName: finalDestination,
      start: startDate,
      end: endDate,
      areaName: finalAreaName,
      purpose: storedPurpose,
      driverName: storedDriverName,
      driverEmail: storedDriverEmail,
      passengers: storedPassengers,
      notes: storedNotes,
      denialReason: null,
    });

    await dispatchReservationEmail({ reservation, event: "submitted", actor: req.user });

    return res.status(201).json(reservation);
  } catch (err) {
    logger.error(`Error creating reservation: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function getReservationOptions(req, res) {
  try {
    if (req.user.role === "maintenance") {
      return res.status(403).json({ message: "Admin or requestor role required." });
    }

    const [vehicles, areas] = await Promise.all([
      db.vehicle.findAll({
        order: [
          ["make", "ASC"],
          ["model", "ASC"],
          ["id", "ASC"],
        ],
      }),
      db.area.findAll({
        attributes: ["id", "name"],
        order: [["name", "ASC"]],
      }),
    ]);

    return res.json({
      vehicles: vehicles.map((v) => ({
        id: v.id,
        category: v.category,
        make: v.make,
        model: v.model,
        year: v.year,
        areaAssigned: v.areaAssigned,
        status: v.status,
        passengerCapacity: v.passengerCapacity,
      })),
      areas,
    });
  } catch (err) {
    logger.error(`Error loading reservation options: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function listReservations(req, res) {
  try {
    if (req.user.role === "maintenance") {
      return res.status(403).json({ message: "Admin role required." });
    }

    let whereClause = {};
    if (isSystemAdmin(req.user)) {
      whereClause = {};
    } else if (req.user.role === "area_admin") {
      whereClause = req.user.areaName
        ? { [Op.or]: [{ areaName: req.user.areaName }, { requestorId: req.user.id }] }
        : { requestorId: req.user.id };
    } else {
      whereClause = { requestorId: req.user.id };
    }

    const reservations = await db.reservation.findAll({
      where: whereClause,
      order: [
        ["start", "DESC"],
        ["id", "DESC"],
      ],
    });

    return res.json(reservations);
  } catch (err) {
    logger.error(`Error listing reservations: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function getReservation(req, res) {
  try {
    if (req.user.role === "maintenance") {
      return res.status(404).json({ message: "Reservation not found." });
    }

    const reservation = await db.reservation.findByPk(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (isSystemAdmin(req.user)) {
      return res.json(reservation);
    }

    if (req.user.role === "area_admin") {
      if (reservation.areaName === req.user.areaName || reservation.requestorId === req.user.id) {
        return res.json(reservation);
      }
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (req.user.role === "requestor") {
      if (reservation.requestorId === req.user.id) {
        return res.json(reservation);
      }
      return res.status(404).json({ message: "Reservation not found." });
    }

    return res.status(404).json({ message: "Reservation not found." });
  } catch (err) {
    logger.error(`Error fetching reservation: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function approveReservation(req, res) {
  try {
    if (
      req.user.role !== "system_admin" &&
      req.user.role !== "admin" &&
      req.user.role !== "area_admin"
    ) {
      return res.status(403).json({ message: "Admin role required." });
    }

    const reservation = await db.reservation.findByPk(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (req.user.role === "area_admin" && reservation.areaName !== req.user.areaName) {
      return res.status(403).json({ message: "Area admin access restricted." });
    }

    if (reservation.status !== "pending") {
      return res.status(400).json({ message: "This reservation cannot be approved." });
    }

    reservation.status = "approved";
    await reservation.save();
    await dispatchReservationEmail({ reservation, event: "approved", actor: req.user });

    return res.json(reservation);
  } catch (err) {
    logger.error(`Error approving reservation: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function denyReservation(req, res) {
  try {
    if (
      req.user.role !== "system_admin" &&
      req.user.role !== "admin" &&
      req.user.role !== "area_admin"
    ) {
      return res.status(403).json({ message: "Admin role required." });
    }

    const reason = req.body.reason ? String(req.body.reason).trim() : "";
    if (!reason) {
      return res.status(400).json({ message: "A denial reason is required." });
    }

    const reservation = await db.reservation.findByPk(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (req.user.role === "area_admin" && reservation.areaName !== req.user.areaName) {
      return res.status(403).json({ message: "Area admin access restricted." });
    }

    if (reservation.status !== "pending") {
      return res.status(400).json({ message: "This reservation cannot be denied." });
    }

    reservation.status = "denied";
    reservation.denialReason = reason;
    await reservation.save();
    await dispatchReservationEmail({ reservation, event: "denied", actor: req.user });

    return res.json(reservation);
  } catch (err) {
    logger.error(`Error denying reservation: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function cancelReservation(req, res) {
  try {
    const reservation = await db.reservation.findByPk(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    let hasAccess = false;
    if (isSystemAdmin(req.user)) {
      hasAccess = true;
    } else if (
      req.user.role === "area_admin" &&
      (reservation.areaName === req.user.areaName || reservation.requestorId === req.user.id)
    ) {
      hasAccess = true;
    } else if (req.user.role === "requestor" && reservation.requestorId === req.user.id) {
      hasAccess = true;
    }

    if (!hasAccess) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (reservation.status === "denied" || reservation.status === "cancelled") {
      return res.status(400).json({ message: "This reservation cannot be cancelled." });
    }

    reservation.status = "cancelled";
    await reservation.save();
    await dispatchReservationEmail({ reservation, event: "cancelled", actor: req.user });

    return res.json(reservation);
  } catch (err) {
    logger.error(`Error cancelling reservation: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}