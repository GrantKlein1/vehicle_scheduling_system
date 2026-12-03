import { Router } from "express";
import { authenticate } from "../authorization/authorization.js";
import {
  createReservation,
  listReservations,
  getReservationOptions,
  getReservation,
  approveReservation,
  denyReservation,
  cancelReservation,
  changeReservationVehicles,
} from "../controllers/reservation.controller.js";
import { createServiceRequest } from "../controllers/serviceRequest.controller.js";
import { listReservationEmails, rejectEmailMutation } from "../controllers/email.controller.js";

const router = Router();

router.use(authenticate);

router.post("/reservations", createReservation);
router.get("/reservations", listReservations);
router.get("/reservations/options", getReservationOptions);
router.get("/reservations/:id/emails", listReservationEmails);
router.put("/reservations/:id/emails/:emailId", rejectEmailMutation);
router.delete("/reservations/:id/emails/:emailId", rejectEmailMutation);
router.get("/reservations/:id", getReservation);
router.put("/reservations/:id/vehicles", changeReservationVehicles);
router.post("/reservations/:id/approve", approveReservation);
router.post("/reservations/:id/deny", denyReservation);
router.post("/reservations/:id/cancel", cancelReservation);
router.post("/reservations/:id/service-requests", createServiceRequest);

export default router;