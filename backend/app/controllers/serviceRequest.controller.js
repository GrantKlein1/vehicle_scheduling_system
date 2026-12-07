import db from "../models/index.js";
import logger from "../config/logger.js";
import {
  loadReservation,
  refreshReservationStatuses,
  vehicleIdsOnReservation,
} from "../services/reservationQueries.js";

const SERVICEABLE_STATUSES = new Set(["approved", "in_progress", "completed"]);
const REQUEST_MAX = 120;
const DETAILS_MAX = 2000;

export async function createServiceRequest(req, res) {
  try {
    if (req.user.role !== "requestor") {
      return res.status(403).json({ message: "Requestor role required." });
    }

    await refreshReservationStatuses();
    const reservation = await loadReservation(req.params.id);
    if (!reservation || reservation.requestorId !== req.user.id) {
      return res.status(404).json({ message: "Reservation not found." });
    }

    if (!SERVICEABLE_STATUSES.has(String(reservation.status || "").toLowerCase())) {
      return res.status(400).json({
        message: "A service request can only be created for an approved, in-progress, or completed reservation.",
      });
    }

    const vehicleId = Number(req.body?.vehicleId);
    if (!Number.isInteger(vehicleId) || !vehicleIdsOnReservation(reservation).has(vehicleId)) {
      return res.status(400).json({ message: "Choose a vehicle on this reservation." });
    }

    const requestText = typeof req.body?.request === "string" ? req.body.request.trim() : "";
    if (!requestText) {
      return res.status(400).json({ message: "A service request is required." });
    }
    if (requestText.length > REQUEST_MAX) {
      return res.status(400).json({ message: "Service request must be 120 characters or fewer." });
    }

    const detailsText = typeof req.body?.details === "string" ? req.body.details.trim() : "";
    if (detailsText.length > DETAILS_MAX) {
      return res.status(400).json({ message: "Additional information must be 2000 characters or fewer." });
    }

    const created = await db.serviceRequest.create({
      reservationId: reservation.id,
      vehicleId,
      requestorId: req.user.id,
      request: requestText,
      details: detailsText || null,
    });

    return res.status(201).json(created);
  } catch (err) {
    logger.error(`Error creating service request: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
}
