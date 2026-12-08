import { Op } from "sequelize";
import db from "../models/index.js";
import { ASSIGNABLE_ROLES, ROLES, isAreaAdmin, isSystemAdmin } from "../authorization/roles.js";

function presentUser(user) {
  return {
    id: user.id,
    fName: user.fName,
    lName: user.lName,
    email: user.email,
    role: user.role,
    areaId: user.areaId ?? null,
    areaName: user.area?.name ?? null,
  };
}

function userQuery() {
  return {
    attributes: ["id", "fName", "lName", "email", "role", "areaId"],
    include: [{ model: db.area, attributes: ["id", "name"] }],
  };
}

export async function listAssignableAreas(_req, res) {
  try {
    const areas = await db.area.findAll({
      attributes: ["id", "name"],
      order: [
        ["name", "ASC"],
        ["id", "ASC"],
      ],
    });
    return res.status(200).json(areas);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
}

export async function listUsers(_req, res) {
  try {
    const users = await db.user.findAll({
      ...userQuery(),
      order: [
        ["lName", "ASC"],
        ["fName", "ASC"],
        ["email", "ASC"],
      ],
    });
    return res.status(200).json(users.map(presentUser));
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
}

function parseAreaId(value) {
  if (value == null || value === "") {
    return null;
  }
  const id = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

export async function updateUser(req, res) {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId)) {
      return res.status(404).json({ message: `User with id=${req.params.userId} not found.` });
    }

    const user = await db.user.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: `User with id=${req.params.userId} not found.` });
    }

    const role = req.body?.role;
    if (!ASSIGNABLE_ROLES.includes(role)) {
      return res.status(400).json({
        message: "Role must be requestor, system_admin, area_admin, or maintenance.",
      });
    }

    if (isAreaAdmin(req.user) && !isSystemAdmin(req.user)) {
      if (isSystemAdmin(user)) {
        return res.status(403).json({ message: "Area admins cannot change a system admin." });
      }
      if (user.role === ROLES.AREA_ADMIN) {
        return res.status(403).json({ message: "Area admins cannot change an area admin." });
      }
      if (user.role !== ROLES.REQUESTOR && user.role !== ROLES.MAINTENANCE) {
        return res.status(403).json({
          message: "Area admins can only change requestors and maintenance users.",
        });
      }
      if (role === ROLES.SYSTEM_ADMIN) {
        return res.status(403).json({ message: "Area admins cannot assign the system admin role." });
      }
    }

    let areaId = null;
    if (role === ROLES.AREA_ADMIN) {
      areaId = parseAreaId(req.body?.areaId);
      if (areaId == null) {
        return res.status(400).json({ message: "An area admin must be assigned to an area." });
      }
      const area = await db.area.findByPk(areaId);
      if (!area) {
        return res.status(400).json({ message: "An area admin must be assigned to an existing area." });
      }
    }

    if (isSystemAdmin(user) && role !== ROLES.SYSTEM_ADMIN) {
      const adminCount = await db.user.count({
        where: { role: { [Op.in]: [ROLES.SYSTEM_ADMIN, ROLES.LEGACY_ADMIN] } },
      });
      if (adminCount <= 1) {
        return res.status(400).json({ message: "At least one system admin is required." });
      }
    }

    await user.update({ role, areaId });
    const saved = await db.user.findByPk(user.id, userQuery());
    return res.status(200).json({
      message: "User was updated successfully.",
      user: presentUser(saved),
    });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
}

export async function deleteUser(req, res) {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId)) {
      return res.status(404).json({ message: `User with id=${req.params.userId} not found.` });
    }

    const user = await db.user.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: `User with id=${req.params.userId} not found.` });
    }

    if (isSystemAdmin(user)) {
      const adminCount = await db.user.count({
        where: { role: { [Op.in]: [ROLES.SYSTEM_ADMIN, ROLES.LEGACY_ADMIN] } },
      });
      if (adminCount <= 1) {
        return res.status(400).json({ message: "At least one system admin is required." });
      }
    }

    if (Number(req.user.id) === user.id) {
      return res.status(400).json({ message: "You cannot delete your own account." });
    }

    await db.serviceRequest.update({ closedById: null }, { where: { closedById: user.id } });
    await user.destroy();
    return res.status(200).json({ message: "User was deleted successfully." });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
}
