import { Router } from "express";
import { authenticate, requireAnyAdmin, requireSystemAdmin } from "../authorization/authorization.js";
import {
  deleteUser,
  listAssignableAreas,
  listUsers,
  updateUser,
} from "../controllers/user.controller.js";

const router = Router();

router.use(authenticate);

router.get("/areas", requireAnyAdmin, listAssignableAreas);
router.get("/users", requireAnyAdmin, listUsers);
router.put("/users/:userId", requireAnyAdmin, updateUser);
router.delete("/users/:userId", requireSystemAdmin, deleteUser);

export default router;
