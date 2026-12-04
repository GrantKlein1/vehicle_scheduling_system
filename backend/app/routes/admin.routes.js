import { Router } from "express";
import { authenticate, requireAdmin } from "../authorization/authorization.js";
import { getAdminSchedule } from "../controllers/admin.controller.js";

const router = Router();

router.get("/schedule", authenticate, requireAdmin, getAdminSchedule);

export default router;