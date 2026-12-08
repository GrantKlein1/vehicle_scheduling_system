import { Sequelize } from "sequelize";
import sequelize from "../config/sequelizeInstance.js";
import logger from "../config/logger.js";
import { ROLES } from "../authorization/roles.js";
import {
  clearStrayAreaAssignments,
  ensureAdminTypeSchema,
  migrateLegacyAdmins,
} from "../migrations/adminTypes.js";
import userModel from "./user.model.js";
import sessionModel from "./session.model.js";
import areaModel from "./area.model.js";
import vehicleModel, { DEFAULT_VEHICLE_STATUS } from "./vehicle.model.js";
import driverModel from "./driver.model.js";
import destinationModel from "./destination.model.js";
import mileageLogModel from "./mileageLog.model.js";
import serviceLogModel from "./serviceLog.model.js";
import reservationModel from "./reservation.model.js";
import reservationVehicleModel from "./reservationVehicle.model.js";
import reservationDriverModel from "./reservationDriver.model.js";
import serviceRequestModel from "./serviceRequest.model.js";
import emailModel from "./email.model.js";

const db = {};
db.Sequelize = Sequelize;
db.sequelize = sequelize;
db.area = areaModel(sequelize, Sequelize);
db.user = userModel(sequelize, Sequelize);
db.session = sessionModel(sequelize, Sequelize);
db.vehicle = vehicleModel(sequelize, Sequelize);
db.driver = driverModel(sequelize, Sequelize);
db.destination = destinationModel(sequelize, Sequelize);
db.mileageLog = mileageLogModel(sequelize, Sequelize);
db.serviceLog = serviceLogModel(sequelize, Sequelize);
db.reservation = reservationModel(sequelize, Sequelize);
db.reservationVehicle = reservationVehicleModel(sequelize, Sequelize);
db.reservationDriver = reservationDriverModel(sequelize, Sequelize);
db.serviceRequest = serviceRequestModel(sequelize, Sequelize);
db.email = emailModel(sequelize, Sequelize);

db.user.hasMany(db.session, { foreignKey: "userId", onDelete: "CASCADE" });
db.session.belongsTo(db.user, { foreignKey: "userId" });

db.user.hasMany(db.reservation, { foreignKey: "requestorId", onDelete: "CASCADE" });
db.reservation.belongsTo(db.user, { foreignKey: "requestorId", as: "requestor" });

db.vehicle.hasMany(db.reservation, { foreignKey: "vehicleId", onDelete: "RESTRICT" });
db.reservation.belongsTo(db.vehicle, { foreignKey: "vehicleId", as: "vehicle" });

db.reservation.hasMany(db.reservationVehicle, {
  foreignKey: "reservationId",
  as: "assignedVehicles",
  onDelete: "CASCADE",
});
db.reservationVehicle.belongsTo(db.reservation, { foreignKey: "reservationId" });
db.vehicle.hasMany(db.reservationVehicle, {
  foreignKey: "vehicleId",
  as: "reservationAssignments",
  onDelete: "RESTRICT",
});
db.reservationVehicle.belongsTo(db.vehicle, { foreignKey: "vehicleId" });

db.reservation.hasMany(db.reservationDriver, {
  foreignKey: "reservationId",
  as: "assignedDrivers",
  onDelete: "CASCADE",
});
db.reservationDriver.belongsTo(db.reservation, { foreignKey: "reservationId" });
db.driver.hasMany(db.reservationDriver, {
  foreignKey: "driverId",
  onDelete: "SET NULL",
});
db.reservationDriver.belongsTo(db.driver, { foreignKey: "driverId" });

db.reservation.hasMany(db.serviceRequest, { foreignKey: "reservationId", onDelete: "CASCADE" });
db.serviceRequest.belongsTo(db.reservation, { foreignKey: "reservationId" });
db.vehicle.hasMany(db.serviceRequest, {
  foreignKey: "vehicleId",
  as: "serviceRequests",
  onDelete: "CASCADE",
});
db.serviceRequest.belongsTo(db.vehicle, { foreignKey: "vehicleId", as: "vehicle" });
db.user.hasMany(db.serviceRequest, { foreignKey: "requestorId", onDelete: "CASCADE" });
db.serviceRequest.belongsTo(db.user, { foreignKey: "requestorId", as: "requestor" });
db.serviceRequest.belongsTo(db.user, { foreignKey: "closedById", as: "closedBy" });

db.reservation.hasMany(db.email, { foreignKey: "reservationId", onDelete: "CASCADE" });
db.email.belongsTo(db.reservation, { foreignKey: "reservationId" });

db.area.hasMany(db.user, { foreignKey: "areaId", onDelete: "RESTRICT" });
db.user.belongsTo(db.area, { foreignKey: "areaId" });

db.user.addHook("beforeValidate", async (user) => {
  if (user.role === ROLES.LEGACY_ADMIN) {
    user.role = ROLES.SYSTEM_ADMIN;
    user.areaId = null;
  }

  if (user.role === ROLES.AREA_ADMIN) {
    if (user.areaId == null) {
      throw new Error("An area admin must be assigned to an area.");
    }
    const area = await db.area.findByPk(user.areaId);
    if (!area) {
      throw new Error("An area admin must be assigned to an existing area.");
    }
    return;
  }

  if (user.areaId != null) {
    throw new Error("Only an area admin can be assigned to an area.");
  }
});

const SEEDED_AREAS = ["Athletics", "Support Central", "Maintenance"];
db.vehicle.hasMany(db.mileageLog, {
  foreignKey: "vehicleId",
  onDelete: "CASCADE",
  as: "mileageLogs",
});
db.mileageLog.belongsTo(db.vehicle, { foreignKey: "vehicleId" });

db.vehicle.hasMany(db.serviceLog, {
  foreignKey: "vehicleId",
  onDelete: "CASCADE",
  as: "serviceLogs",
});
db.serviceLog.belongsTo(db.vehicle, { foreignKey: "vehicleId" });

const REMOVED_SEEDED_USERS = ["admin@eagles.oc.edu", "maint@eagles.oc.edu"];

db.seedAreas = async () => {
  for (const name of SEEDED_AREAS) {
    const existing = await db.area.findOne({ where: { name } });
    if (!existing) {
      await db.area.create({ name });
    }
  }
};

db.removeSeededRoleUsers = async () => {
  const users = await db.user.findAll({
    where: { email: { [Sequelize.Op.in]: REMOVED_SEEDED_USERS } },
  });

  let removed = 0;
  for (const user of users) {
    if (user.role === ROLES.SYSTEM_ADMIN || user.role === ROLES.LEGACY_ADMIN) {
      const adminCount = await db.user.count({
        where: { role: { [Sequelize.Op.in]: [ROLES.SYSTEM_ADMIN, ROLES.LEGACY_ADMIN] } },
      });
      if (adminCount <= 1) {
        logger.info(`Left ${user.email} in place because they are the only system admin.`);
        continue;
      }
    }

    await db.serviceRequest.update({ closedById: null }, { where: { closedById: user.id } });
    await user.destroy();
    removed += 1;
  }
  return removed;
};

function tableNameList(tables) {
  return tables.map((table) => {
    if (typeof table === "string") {
      return table.toLowerCase();
    }
    const name = table.tableName || table.table_name || table.name || "";
    return String(name).toLowerCase();
  });
}

db.backfillVehicleStatuses = async () => {
  const queryInterface = db.sequelize.getQueryInterface();
  const tables = tableNameList(await queryInterface.showAllTables());
  if (!tables.includes("vehicles")) {
    return;
  }

  const columns = await queryInterface.describeTable("vehicles");
  const columnNames = Object.keys(columns).map((name) => name.toLowerCase());
  if (!columnNames.includes("status")) {
    await queryInterface.addColumn("vehicles", "status", {
      type: Sequelize.STRING(32),
      allowNull: false,
      defaultValue: DEFAULT_VEHICLE_STATUS,
    });
  }

  await db.vehicle.update(
    { status: DEFAULT_VEHICLE_STATUS },
    {
      where: {
        [Sequelize.Op.or]: [{ status: null }, { status: "" }],
      },
    }
  );
};

db.backfillServiceRequestColumns = async () => {
  const queryInterface = db.sequelize.getQueryInterface();
  const tables = tableNameList(await queryInterface.showAllTables());
  if (!tables.includes("service_requests")) {
    return;
  }

  const columns = await queryInterface.describeTable("service_requests");
  const columnNames = Object.keys(columns).map((name) => name.toLowerCase());
  if (!columnNames.includes("status")) {
    await queryInterface.addColumn("service_requests", "status", {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: "open",
    });
  }
  if (!columnNames.includes("notes")) {
    await queryInterface.addColumn("service_requests", "notes", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  }
  if (!columnNames.includes("closedat")) {
    await queryInterface.addColumn("service_requests", "closedAt", {
      type: Sequelize.DATE,
      allowNull: true,
    });
  }
  if (!columnNames.includes("closedbyid")) {
    await queryInterface.addColumn("service_requests", "closedById", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  }

  await db.serviceRequest.update(
    { status: "open" },
    {
      where: {
        [Sequelize.Op.or]: [{ status: null }, { status: "" }],
      },
    }
  );
};

db.ensureAdminTypeSchema = () => ensureAdminTypeSchema(db.sequelize);

db.migrateLegacyAdmins = async () => {
  const count = await migrateLegacyAdmins(db.user);
  if (count > 0) {
    logger.info(`Migrated ${count} legacy admin account(s) to system_admin.`);
  }
  return count;
};

db.clearStrayAreaAssignments = async () => {
  const count = await clearStrayAreaAssignments(db.user);
  if (count > 0) {
    logger.info(`Cleared area assignments on ${count} non-area-admin account(s).`);
  }
  return count;
};

/** Schema, legacy admin rewrite, area placeholders, then removal of placeholder users. */
db.prepareAdminTypes = async () => {
  await db.ensureAdminTypeSchema();
  await db.migrateLegacyAdmins();
  await db.clearStrayAreaAssignments();
  await db.seedAreas();
  await db.removeSeededRoleUsers();
};

export default db;
