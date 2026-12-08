import { Router } from "express";
import { authenticate, requireAnyAdmin, requireFleetAccess } from "../authorization/authorization.js";
import {
  getAdminSchedule,
  getMaintenanceOverview,
  updateServiceRequest,
} from "../controllers/admin.controller.js";

const router = Router();

router.get("/schedule", authenticate, requireAnyAdmin, getAdminSchedule);
router.get("/maintenance", authenticate, requireFleetAccess, getMaintenanceOverview);
router.patch("/service-requests/:id", authenticate, requireFleetAccess, updateServiceRequest);

export default router;
