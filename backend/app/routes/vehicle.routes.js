import { Router } from "express";
import { authenticate, requireAnyAdmin, requireFleetAccess } from "../authorization/authorization.js";
import {
  createMileageLog,
  createServiceLog,
  createVehicle,
  deleteVehicle,
  getVehicle,
  listVehicles,
  updateServiceComment,
  updateVehicle,
  updateVehicleStatus,
} from "../controllers/vehicle.controller.js";
import {
  createDestination,
  deleteDestination,
  listDestinations,
  updateDestination,
} from "../controllers/destination.controller.js";

const router = Router();

router.post("/vehicles", authenticate, requireAnyAdmin, createVehicle);
router.get("/vehicles", authenticate, requireFleetAccess, listVehicles);
router.get("/vehicles/:vehicleId", authenticate, requireFleetAccess, getVehicle);
router.put("/vehicles/:vehicleId", authenticate, requireAnyAdmin, updateVehicle);
router.delete("/vehicles/:vehicleId", authenticate, requireAnyAdmin, deleteVehicle);
router.post("/destinations", authenticate, createDestination);
router.get("/destinations", authenticate, listDestinations);
router.put("/destinations/:destinationId", authenticate, updateDestination);
router.delete("/destinations/:destinationId", authenticate, deleteDestination);
router.post("/vehicles/:vehicleId/mileage-logs", authenticate, requireFleetAccess, createMileageLog);
router.post("/vehicles/:vehicleId/service-logs", authenticate, requireFleetAccess, createServiceLog);
router.patch(
  "/vehicles/:vehicleId/status",
  authenticate,
  requireFleetAccess,
  updateVehicleStatus
);
router.patch(
  "/vehicles/:vehicleId/service-logs/:serviceLogId",
  authenticate,
  requireFleetAccess,
  updateServiceComment
);

export default router;
