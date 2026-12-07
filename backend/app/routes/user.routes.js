import { Router } from "express";
import { authenticate, requireSystemAdmin } from "../authorization/authorization.js";
import { listUsers, updateUser } from "../controllers/user.controller.js";

const router = Router();

router.use(authenticate);
router.use(requireSystemAdmin);

router.get("/users", listUsers);
router.put("/users/:userId", updateUser);

export default router;
