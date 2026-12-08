import { Op } from "sequelize";
import { canAccessArea, isAreaAdmin } from "../authorization/roles.js";
import { SERVICE_REQUEST_STATUSES } from "../models/serviceRequest.model.js";
import { VEHICLE_STATUSES } from "../models/vehicle.model.js";
import db from "../models/index.js";
import { presentReservation, refreshReservationStatuses } from "../services/reservationQueries.js";
import { validateService } from "./vehicle.controller.js";

const NOTES_MAX = 2000;

function reservationInclude() {
  return [
    {
      model: db.reservationVehicle,
      as: "assignedVehicles",
      attributes: ["id", "vehicleId", "vehicleName"],
      separate: true,
    },
    {
      model: db.reservationDriver,
      as: "assignedDrivers",
      attributes: ["id", "driverId", "driverName", "driverEmail"],
      separate: true,
    },
    {
      model: db.user,
      as: "requestor",
      attributes: ["id", "fName", "lName", "email"],
    },
  ];
}

function presentUserSummary(user) {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    fName: user.fName,
    lName: user.lName,
    email: user.email,
  };
}

function presentServiceRequest(request) {
  const row = typeof request.toJSON === "function" ? request.toJSON() : { ...request };
  return {
    id: row.id,
    reservationId: row.reservationId,
    vehicleId: row.vehicleId,
    requestorId: row.requestorId,
    request: row.request,
    details: row.details ?? null,
    status: row.status || "open",
    notes: row.notes ?? null,
    createdAt: row.createdAt,
    closedAt: row.closedAt ?? null,
    closedById: row.closedById ?? null,
    requestor: presentUserSummary(row.requestor),
    closedBy: presentUserSummary(row.closedBy),
  };
}

function presentVehicleMaintenance(vehicle) {
  const row = typeof vehicle.toJSON === "function" ? vehicle.toJSON() : { ...vehicle };
  const requests = [...(row.serviceRequests || [])]
    .map(presentServiceRequest)
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "open" ? -1 : 1;
      }
      const timeDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (timeDiff !== 0 && !Number.isNaN(timeDiff)) {
        return timeDiff;
      }
      return b.id - a.id;
    });

  const serviceLogs = [...(row.serviceLogs || [])].sort((a, b) => {
    const dateCmp = String(b.entryDate || "").localeCompare(String(a.entryDate || ""));
    return dateCmp !== 0 ? dateCmp : b.id - a.id;
  });

  const mileageLogs = [...(row.mileageLogs || [])].sort((a, b) => {
    const dateCmp = String(b.entryDate || "").localeCompare(String(a.entryDate || ""));
    return dateCmp !== 0 ? dateCmp : b.id - a.id;
  });

  const openServiceRequestCount = requests.filter((r) => r.status === "open").length;
  const needsServicing =
    openServiceRequestCount > 0 || row.status === "in_repair" || row.status === "out_of_service";

  return {
    id: row.id,
    category: row.category,
    make: row.make,
    model: row.model,
    year: row.year,
    vin: row.vin,
    purchasedDate: row.purchasedDate,
    color: row.color,
    passengerCapacity: row.passengerCapacity,
    licensePlateNumber: row.licensePlateNumber,
    licensePlateExpirationMonth: row.licensePlateExpirationMonth,
    areaAssigned: row.areaAssigned,
    status: row.status,
    openServiceRequestCount,
    needsServicing,
    serviceRequests: requests,
    serviceLogs,
    mileageLogs,
  };
}

export async function getAdminSchedule(req, res, next) {
  try {
    await refreshReservationStatuses();
    const areaScoped = isAreaAdmin(req.user);
    const vehicleWhere = areaScoped ? { areaAssigned: req.user.areaName } : {};
    const reservationScope = areaScoped ? { areaName: req.user.areaName } : {};

    const [vehicles, pendingReservations, calendarReservations] = await Promise.all([
      db.vehicle.findAll({
        where: vehicleWhere,
        include: [
          { model: db.mileageLog, as: "mileageLogs" },
          { model: db.serviceLog, as: "serviceLogs" },
        ],
        order: [
          ["make", "ASC"],
          ["model", "ASC"],
          ["id", "ASC"],
        ],
      }),
      db.reservation.findAll({
        where: {
          ...reservationScope,
          status: "pending",
        },
        include: reservationInclude(),
        order: [
          ["start", "ASC"],
          ["id", "ASC"],
        ],
      }),
      db.reservation.findAll({
        where: {
          ...reservationScope,
          status: { [Op.in]: ["pending", "approved", "in_progress", "completed"] },
        },
        include: reservationInclude(),
        order: [
          ["start", "ASC"],
          ["id", "ASC"],
        ],
      }),
    ]);

    return res.status(200).json({
      vehicles,
      schedules: vehicles.map((v) => ({
        vehicleId: v.id,
        vehicle: v,
        mileageLogs: v.mileageLogs ?? [],
        serviceLogs: v.serviceLogs ?? [],
      })),
      pendingReservations: pendingReservations.map(presentReservation),
      calendarReservations: calendarReservations.map(presentReservation),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMaintenanceOverview(req, res, next) {
  try {
    const vehicleWhere = isAreaAdmin(req.user) ? { areaAssigned: req.user.areaName } : {};

    const vehicles = await db.vehicle.findAll({
      where: vehicleWhere,
      include: [
        {
          model: db.serviceRequest,
          as: "serviceRequests",
          include: [
            {
              model: db.user,
              as: "requestor",
              attributes: ["id", "fName", "lName", "email"],
            },
            {
              model: db.user,
              as: "closedBy",
              attributes: ["id", "fName", "lName", "email"],
            },
          ],
        },
        { model: db.serviceLog, as: "serviceLogs" },
        { model: db.mileageLog, as: "mileageLogs" },
      ],
      order: [
        ["make", "ASC"],
        ["model", "ASC"],
        ["id", "ASC"],
      ],
    });

    const presented = vehicles.map(presentVehicleMaintenance).sort((a, b) => {
      if (a.needsServicing !== b.needsServicing) {
        return a.needsServicing ? -1 : 1;
      }
      if (b.openServiceRequestCount !== a.openServiceRequestCount) {
        return b.openServiceRequestCount - a.openServiceRequestCount;
      }
      const makeCmp = String(a.make || "").localeCompare(String(b.make || ""));
      if (makeCmp !== 0) {
        return makeCmp;
      }
      const modelCmp = String(a.model || "").localeCompare(String(b.model || ""));
      return modelCmp !== 0 ? modelCmp : a.id - b.id;
    });

    return res.status(200).json({ vehicles: presented });
  } catch (err) {
    return next(err);
  }
}

export async function updateServiceRequest(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(404).json({ message: "Service request not found." });
    }

    const serviceRequest = await db.serviceRequest.findByPk(id, {
      include: [{ model: db.vehicle, as: "vehicle" }],
    });
    if (!serviceRequest) {
      return res.status(404).json({ message: "Service request not found." });
    }

    if (isAreaAdmin(req.user) && !canAccessArea(req.user, serviceRequest.vehicle?.areaAssigned)) {
      return res.status(403).json({ message: "You do not have access to this area." });
    }

    const body = req.body ?? {};
    const updates = {};

    if (body.status !== undefined) {
      const nextStatus = typeof body.status === "string" ? body.status.trim().toLowerCase() : "";
      if (!SERVICE_REQUEST_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ message: "Service request status must be open or closed." });
      }
      updates.status = nextStatus;
      if (nextStatus === "closed") {
        updates.closedAt = new Date();
        updates.closedById = req.user.id;
      } else {
        updates.closedAt = null;
        updates.closedById = null;
      }
    }

    if (body.notes !== undefined) {
      if (body.notes !== null && typeof body.notes !== "string") {
        return res.status(400).json({ message: "Notes must be text." });
      }
      const trimmedNotes = body.notes === null ? "" : body.notes.trim();
      if (trimmedNotes.length > NOTES_MAX) {
        return res.status(400).json({ message: "Notes must be 2000 characters or fewer." });
      }
      updates.notes = trimmedNotes || null;
    }

    let nextVehicleStatus = null;
    if (body.vehicleStatus !== undefined && body.vehicleStatus !== null && body.vehicleStatus !== "") {
      const candidate = typeof body.vehicleStatus === "string" ? body.vehicleStatus.trim() : "";
      if (!VEHICLE_STATUSES.includes(candidate)) {
        return res.status(400).json({ message: "Invalid vehicle status." });
      }
      nextVehicleStatus = candidate;
    }

    let validatedServiceLog = null;
    if (body.serviceLog != null) {
      const validated = validateService(body.serviceLog);
      if (validated.error) {
        return res.status(400).json({ message: validated.error });
      }
      validatedServiceLog = validated.value;
    }

    await db.sequelize.transaction(async (transaction) => {
      if (Object.keys(updates).length > 0) {
        await serviceRequest.update(updates, { transaction });
      }
      if (nextVehicleStatus && serviceRequest.vehicle) {
        await serviceRequest.vehicle.update({ status: nextVehicleStatus }, { transaction });
      }
      if (validatedServiceLog && serviceRequest.vehicle) {
        await db.serviceLog.create(
          {
            ...validatedServiceLog,
            vehicleId: serviceRequest.vehicle.id,
          },
          { transaction }
        );
      }
    });

    const refreshed = await db.serviceRequest.findByPk(serviceRequest.id, {
      include: [
        { model: db.vehicle, as: "vehicle" },
        { model: db.user, as: "requestor", attributes: ["id", "fName", "lName", "email"] },
        { model: db.user, as: "closedBy", attributes: ["id", "fName", "lName", "email"] },
      ],
    });

    return res.status(200).json({
      ...presentServiceRequest(refreshed),
      vehicle: refreshed.vehicle
        ? {
          id: refreshed.vehicle.id,
          status: refreshed.vehicle.status,
          areaAssigned: refreshed.vehicle.areaAssigned,
        }
        : null,
    });
  } catch (err) {
    return next(err);
  }
}
