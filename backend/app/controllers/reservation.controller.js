import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import db from "../models/index.js";
import logger from "../config/logger.js";
import { isAnyAdmin, isAreaAdmin, isSystemAdmin } from "../authorization/roles.js";
import { dispatchReservationEmail } from "../services/reservationEmail.js";
import {
  driversFromReservation,
  loadReservation,
  presentReservation,
  reservationIncludes,
  reservationScopeWhere,
  validateReservationInput,
  vehicleIdsOnReservation,
  vehicleDisplayName,
  writeReservationDrivers,
  writeReservationVehicles,
} from "../services/reservationQueries.js";

export async function createReservation(req, res) {
  try {
    const validated = await validateReservationInput(req.body);
    if (validated.error) {
      return res.status(validated.error.status).json({ message: validated.error.message });
    }

    const {
      vehicles,
      startDate,
      endDate,
      destinationName: finalDestination,
      areaName: finalAreaName,
      passengers: storedPassengers,
      purpose: storedPurpose,
      driverName: storedDriverName,
      driverEmail: storedDriverEmail,
      drivers: storedDrivers,
      notes: storedNotes,
    } = validated.value;

    const reservation = await db.reservation.create({
      requestorId: req.user.id,
      status: "pending",
      vehicleId: vehicles[0].id,
      vehicleName: vehicles.map((vehicle) => vehicleDisplayName(vehicle)).join(", "),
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

    // FR-011: Text summary file generation
    try {
      const storageDir = path.resolve(process.cwd(), "storage", "reservations");
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      const summaryFileName = `reservation-${reservation.id}.txt`;
      const summaryFilePath = path.join(storageDir, summaryFileName);
      const user = await db.user.findByPk(req.user.id);
      const requestorName = user
        ? `${user.fName || ""} ${user.lName || ""}`.trim()
        : `User ${req.user.id}`;
      const requestorEmail = user?.email || "";
      const textContent = [
        `Reservation ID: ${reservation.id}`,
        `Requestor: ${requestorName} (${requestorEmail})`,
        `Vehicle: ${reservation.vehicleName}`,
        `Destination: ${finalDestination}`,
        `Start Time: ${startDate}`,
        `End Time: ${endDate}`,
        `Area: ${finalAreaName || "None"}`,
        `Drivers: ${
          storedDrivers.length
            ? storedDrivers
                .map((driver) =>
                  driver.driverEmail ? `${driver.driverName} (${driver.driverEmail})` : driver.driverName
                )
                .join(", ")
            : "No driver assigned"
        }`,
        `Purpose: ${storedPurpose || "None"}`,
        `Passengers: ${storedPassengers}`,
        `Notes: ${storedNotes || "None"}`,
        `Status: pending`,
      ].join("\n");

      fs.writeFileSync(summaryFilePath, textContent, "utf8");
      reservation.summaryFilePath = `storage/reservations/${summaryFileName}`;
      await reservation.save();
    } catch (fsErr) {
      logger.warn(`Failed to generate summary file: ${fsErr.message}`);
    }

    const written = await writeReservationVehicles(reservation, vehicles);
    if (written.error) {
      await reservation.destroy();
      return res.status(written.error.status).json({ message: written.error.message });
    }

    const writtenDrivers = await writeReservationDrivers(reservation, storedDrivers);
    if (writtenDrivers.error) {
      await reservation.destroy();
      return res.status(writtenDrivers.error.status).json({ message: writtenDrivers.error.message });
    }

    await dispatchReservationEmail({ reservation, event: "submitted", actor: req.user });

    const created = await loadReservation(reservation.id);
    return res.status(201).json(presentReservation(created));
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
    const whereClause = reservationScopeWhere(req.user);
    if (!whereClause) {
      return res.status(403).json({ message: "Admin role required." });
    }

    const reservations = await db.reservation.findAll({
      where: whereClause,
      include: reservationIncludes(),
      order: [
        ["start", "DESC"],
        ["id", "DESC"],
      ],
    });

    return res.json(reservations.map((reservation) => presentReservation(reservation)));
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

    const reservation = await loadReservation(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (isSystemAdmin(req.user)) {
      return res.json(presentReservation(reservation));
    }

    if (req.user.role === "area_admin") {
      if (reservation.areaName === req.user.areaName || reservation.requestorId === req.user.id) {
        return res.json(presentReservation(reservation));
      }
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (req.user.role === "requestor") {
      if (reservation.requestorId === req.user.id) {
        return res.json(presentReservation(reservation));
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

export async function changeReservationVehicles(req, res) {
  try {
    if (!isAnyAdmin(req.user)) {
      return res.status(403).json({ message: "Admin role required." });
    }

    const reservation = await loadReservation(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (isAreaAdmin(req.user) && reservation.areaName !== req.user.areaName) {
      return res.status(403).json({ message: "Area admin access restricted." });
    }

    if (reservation.status !== "pending" && reservation.status !== "approved") {
      return res.status(400).json({ message: "This reservation's vehicles cannot be changed." });
    }

    const validated = await validateReservationInput(
      {
        vehicleId: req.body?.vehicleId,
        vehicleIds: req.body?.vehicleIds,
        destinationName: reservation.destinationName,
        start: reservation.start,
        end: reservation.end,
        areaName: reservation.areaName,
        purpose: reservation.purpose,
        drivers: driversFromReservation(reservation),
        passengers: reservation.passengers,
        notes: reservation.notes,
      },
      { excludeReservationId: reservation.id, skipPastCheck: true }
    );
    if (validated.error) {
      return res.status(validated.error.status).json({ message: validated.error.message });
    }

    const written = await writeReservationVehicles(reservation, validated.value.vehicles, {
      replace: true,
    });
    if (written.error) {
      return res.status(written.error.status).json({ message: written.error.message });
    }

    const updated = await loadReservation(reservation.id);
    return res.json(presentReservation(updated));
  } catch (err) {
    logger.error(`Error changing reservation vehicles: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}

export async function changeReservationDrivers(req, res) {
  try {
    if (!isAnyAdmin(req.user)) {
      return res.status(403).json({ message: "Admin role required." });
    }

    const reservation = await loadReservation(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (isAreaAdmin(req.user) && reservation.areaName !== req.user.areaName) {
      return res.status(403).json({ message: "Area admin access restricted." });
    }

    if (reservation.status !== "pending" && reservation.status !== "approved") {
      return res.status(400).json({ message: "This reservation's drivers cannot be changed." });
    }

    const validated = await validateReservationInput(
      {
        vehicleIds: [...vehicleIdsOnReservation(reservation)],
        destinationName: reservation.destinationName,
        start: reservation.start,
        end: reservation.end,
        areaName: reservation.areaName,
        purpose: reservation.purpose,
        passengers: reservation.passengers,
        notes: reservation.notes,
        drivers: req.body?.drivers,
        driverIds: req.body?.driverIds,
        driverId: req.body?.driverId,
        driverName: req.body?.driverName,
        driverEmail: req.body?.driverEmail,
      },
      { excludeReservationId: reservation.id, skipPastCheck: true }
    );
    if (validated.error) {
      return res.status(validated.error.status).json({ message: validated.error.message });
    }

    const written = await writeReservationDrivers(reservation, validated.value.drivers);
    if (written.error) {
      return res.status(written.error.status).json({ message: written.error.message });
    }

    const updated = await loadReservation(reservation.id);
    return res.json(presentReservation(updated));
  } catch (err) {
    logger.error(`Error changing reservation drivers: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}