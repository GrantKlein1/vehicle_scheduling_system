import { Op } from "sequelize";
import db from "../models/index.js";
import { isSystemAdmin } from "../authorization/roles.js";

/** Feature 6 past-start threshold. Tests use a fixed clock; otherwise now minus 60 seconds. */
export function getPastThreshold() {
  const now = new Date();
  return process.env.NODE_ENV === "test"
    ? new Date("2026-10-28T00:00:00Z").getTime()
    : now.getTime() - 60000;
}

/**
 * List scope for Feature 6. Maintenance returns null so the caller can deny.
 * System admin, including a legacy admin, sees every row.
 */
export function reservationScopeWhere(user) {
  if (user?.role === "maintenance") {
    return null;
  }
  if (isSystemAdmin(user)) {
    return {};
  }
  if (user?.role === "area_admin") {
    return { areaName: user.areaName };
  }
  return { requestorId: user?.id };
}

/** Same visibility rules as getReservation. Maintenance and unknown roles cannot see a row. */
export function canSeeReservation(user, reservation) {
  if (!user || !reservation || user.role === "maintenance") {
    return false;
  }
  if (isSystemAdmin(user)) {
    return true;
  }
  if (user.role === "area_admin") {
    return reservation.areaName === user.areaName;
  }
  if (user.role === "requestor") {
    return reservation.requestorId === user.id;
  }
  return false;
}

function assignedVehicleInclude() {
  return {
    model: db.reservationVehicle,
    as: "assignedVehicles",
    attributes: ["id", "vehicleId", "vehicleName"],
    separate: true,
  };
}

function assignedDriverInclude() {
  return {
    model: db.reservationDriver,
    as: "assignedDrivers",
    attributes: ["id", "driverId", "driverName", "driverEmail"],
    separate: true,
  };
}

export function reservationIncludes() {
  return [assignedVehicleInclude(), assignedDriverInclude()];
}

export function vehicleIdsOnReservation(reservation) {
  const ids = new Set();
  if (reservation?.vehicleId != null) {
    ids.add(Number(reservation.vehicleId));
  }
  const rows = reservation?.assignedVehicles || [];
  for (const row of rows) {
    if (row?.vehicleId != null) {
      ids.add(Number(row.vehicleId));
    }
  }
  return ids;
}

/** Pending or approved reservations whose window overlaps [start, end). */
export async function activeReservationsDuring(startDate, endDate, excludeReservationId = null) {
  const where = {
    status: { [Op.in]: ["pending", "approved"] },
  };
  if (excludeReservationId != null) {
    where.id = { [Op.ne]: excludeReservationId };
  }

  const rows = await db.reservation.findAll({
    where,
    include: [assignedVehicleInclude()],
    order: [["id", "ASC"]],
  });

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  return rows.filter((reservation) => {
    const existingStart = new Date(reservation.start).getTime();
    const existingEnd = new Date(reservation.end).getTime();
    return existingStart < endMs && existingEnd > startMs;
  });
}

/** Pending or approved reservations on the vehicle that overlap [start, end). */
export async function findConflicts(vehicleId, startDate, endDate, excludeReservationId = null) {
  const target = Number(vehicleId);
  const overlapping = await activeReservationsDuring(startDate, endDate, excludeReservationId);
  return overlapping.filter((reservation) => vehicleIdsOnReservation(reservation).has(target));
}

export async function blockedVehicleIdSet(startDate, endDate) {
  const overlapping = await activeReservationsDuring(startDate, endDate);
  const blocked = new Set();
  for (const reservation of overlapping) {
    for (const id of vehicleIdsOnReservation(reservation)) {
      blocked.add(id);
    }
  }
  return blocked;
}

export async function firstOverlapForVehicle(vehicleId, startDate, endDate) {
  const target = Number(vehicleId);
  const overlapping = await activeReservationsDuring(startDate, endDate);
  return overlapping.find((reservation) => vehicleIdsOnReservation(reservation).has(target)) || null;
}

export function driversFromReservation(reservation) {
  const rows = reservation?.assignedDrivers || [];
  if (rows.length > 0) {
    return [...rows]
      .sort((left, right) => left.id - right.id)
      .map((row) => ({
        driverId: row.driverId ?? null,
        driverName: row.driverName,
        driverEmail: row.driverEmail ?? null,
      }));
  }
  const name = reservation?.driverName ? String(reservation.driverName).trim() : "";
  const email = reservation?.driverEmail ? String(reservation.driverEmail).trim() : "";
  if (name || email) {
    return [{ driverId: null, driverName: name || null, driverEmail: email || null }];
  }
  return [];
}

export function presentReservation(reservation) {
  const json = typeof reservation.toJSON === "function" ? reservation.toJSON() : { ...reservation };
  const assigned = [...(json.assignedVehicles || [])].sort((left, right) => left.id - right.id);
  json.vehicles = assigned.length
    ? assigned.map((row) => ({ id: row.vehicleId, name: row.vehicleName }))
    : [{ id: json.vehicleId, name: json.vehicleName }];
  const assignedDrivers = [...(json.assignedDrivers || [])].sort((left, right) => left.id - right.id);
  json.drivers = assignedDrivers.length
    ? assignedDrivers.map((row) => ({
        id: row.driverId ?? null,
        name: row.driverName,
        email: row.driverEmail ?? null,
      }))
    : driversFromReservation(json).map((driver) => ({
        id: driver.driverId,
        name: driver.driverName,
        email: driver.driverEmail,
      }));
  delete json.assignedVehicles;
  delete json.assignedDrivers;
  return json;
}

export async function loadReservation(id) {
  return db.reservation.findByPk(id, { include: reservationIncludes() });
}

export async function writeReservationVehicles(reservation, vehicles, { replace = false } = {}) {
  const names = vehicles.map((vehicle) => vehicleDisplayName(vehicle));
  const joined = names.join(", ");
  if (joined.length > 500) {
    return { error: { status: 400, message: "Too many vehicles for one reservation." } };
  }

  await db.sequelize.transaction(async (transaction) => {
    if (replace) {
      await db.reservationVehicle.destroy({
        where: { reservationId: reservation.id },
        transaction,
      });
    }
    await db.reservationVehicle.bulkCreate(
      vehicles.map((vehicle, index) => ({
        reservationId: reservation.id,
        vehicleId: vehicle.id,
        vehicleName: names[index],
      })),
      { transaction }
    );
    reservation.vehicleId = vehicles[0].id;
    reservation.vehicleName = joined;
    await reservation.save({ transaction });
  });

  return { reservation };
}

export async function writeReservationDrivers(reservation, drivers) {
  const names = drivers.map((driver) => driver.driverName);
  const joined = names.join(", ");
  if (joined.length > 500) {
    return { error: { status: 400, message: "Too many drivers for one reservation." } };
  }

  const firstEmail = drivers.find((driver) => driver.driverEmail)?.driverEmail || null;
  await db.sequelize.transaction(async (transaction) => {
    await db.reservationDriver.destroy({
      where: { reservationId: reservation.id },
      transaction,
    });
    if (drivers.length > 0) {
      await db.reservationDriver.bulkCreate(
        drivers.map((driver) => ({
          reservationId: reservation.id,
          driverId: driver.driverId || null,
          driverName: driver.driverName,
          driverEmail: driver.driverEmail || null,
        })),
        { transaction }
      );
    }
    reservation.driverName = joined || null;
    reservation.driverEmail = firstEmail;
    await reservation.save({ transaction });
  });

  return { reservation };
}

function combinedPassengerCapacity(vehicleList) {
  let total = 0;
  for (const vehicle of vehicleList) {
    const seats = Number(vehicle?.passengerCapacity);
    if (!Number.isInteger(seats) || seats < 1) {
      return null;
    }
    total += seats;
  }
  return total;
}

export function vehicleDisplayName(vehicle) {
  return `${vehicle.year ? vehicle.year + " " : ""}${vehicle.make} ${vehicle.model}`.trim();
}

function rawVehicleList(source) {
  if (Array.isArray(source.vehicleIds)) {
    return source.vehicleIds;
  }
  if (source.vehicleIds != null && source.vehicleIds !== "") {
    return [source.vehicleIds];
  }
  if (source.vehicleId != null && source.vehicleId !== "") {
    return [source.vehicleId];
  }
  return [];
}

function hasVehicleSelection(source) {
  return rawVehicleList(source).some((item) => item != null && item !== "" && item !== 0);
}

function parseVehicleIds(source) {
  const ids = [];
  for (const item of rawVehicleList(source)) {
    if (item == null || item === "" || item === 0) {
      continue;
    }
    const id = typeof item === "number" ? item : Number(item);
    if (!Number.isInteger(id) || id <= 0) {
      return { error: { status: 404, message: "Vehicle not found." } };
    }
    if (!ids.includes(id)) {
      ids.push(id);
    }
  }
  if (ids.length === 0) {
    return { error: { status: 400, message: "Vehicle is required." } };
  }
  return { ids };
}

function rawDriverList(source) {
  if (Array.isArray(source.drivers)) {
    return source.drivers;
  }
  if (Array.isArray(source.driverIds)) {
    return source.driverIds;
  }
  if (source.driverIds != null && source.driverIds !== "") {
    return [source.driverIds];
  }
  if (source.driverId || source.driverName || source.driverEmail) {
    return [
      {
        driverId: source.driverId,
        driverName: source.driverName,
        driverEmail: source.driverEmail,
      },
    ];
  }
  return [];
}

function driverFullName(driver) {
  return `${driver.firstName || ""} ${driver.lastName || ""}`.trim();
}

async function findDriverByName(name) {
  const trimmedName = name.trim().toLowerCase();
  if (!trimmedName) {
    return null;
  }
  const allDrivers = await db.driver.findAll();
  return (
    allDrivers.find((candidate) => {
      const full = driverFullName(candidate).toLowerCase();
      return (
        full === trimmedName ||
        candidate.firstName.toLowerCase() === trimmedName ||
        candidate.lastName.toLowerCase() === trimmedName
      );
    }) || null
  );
}

function driverCoversVehicle(record, vehicle) {
  if (!record || !record.approvedCategories) {
    return true;
  }
  const approvedCategories = record.approvedCategories
    .split(",")
    .map((category) => category.trim().toLowerCase())
    .filter(Boolean);
  const vehicleCategory = (vehicle.category || "").trim().toLowerCase();
  return approvedCategories.includes(vehicleCategory);
}

async function resolveDrivers(source) {
  const resolved = [];
  const seen = new Set();

  for (const item of rawDriverList(source)) {
    let driverId = null;
    let name = "";
    let email = null;

    if (typeof item === "number" || (typeof item === "string" && /^\d+$/.test(item.trim()))) {
      driverId = Number(item);
    } else if (item && typeof item === "object") {
      const rawId = item.driverId ?? item.id;
      if (rawId != null && rawId !== "") {
        driverId = Number(rawId);
      }
      name = String(item.driverName || item.name || "").trim();
      const rawEmail = item.driverEmail || item.email;
      email = rawEmail ? String(rawEmail).trim() : null;
    } else if (typeof item === "string") {
      name = item.trim();
    }

    if (driverId != null && (!Number.isInteger(driverId) || driverId <= 0)) {
      return { error: { status: 404, message: "Driver not found." } };
    }

    let record = null;
    if (driverId) {
      record = await db.driver.findByPk(driverId);
      if (!record) {
        return { error: { status: 404, message: "Driver not found." } };
      }
      name = driverFullName(record);
    } else if (name) {
      record = await findDriverByName(name);
      if (record) {
        driverId = record.id;
        name = driverFullName(record);
      }
    }

    if (!name) {
      continue;
    }

    const key = driverId ? `id:${driverId}` : `name:${name.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    resolved.push({
      driverId: driverId || null,
      driverName: name,
      driverEmail: email,
      record,
    });
  }

  return { drivers: resolved };
}

/**
 * Feature 6 create checks, in the same order, plus the 255-character destination limit.
 * Unknown vehicles stay status 404 so createReservation can keep that response.
 * `vehicleIds` accepts more than one vehicle on the same reservation.
 * `drivers` or `driverIds` accepts more than one driver. A saved reservation needs
 * at least as many drivers as vehicles.
 * `excludeReservationId` keeps a vehicle change from conflicting with itself.
 * `skipPastCheck` is for an admin reassigning vehicles on a trip that has already started.
 * `skipDriverMinimum` lets a draft be checked before drivers are chosen.
 */
export async function validateReservationInput(body, options = {}) {
  const source = body ?? {};
  const {
    destinationName,
    start,
    end,
    areaName,
    purpose,
    passengers,
    notes,
  } = source;

  if (!hasVehicleSelection(source)) {
    return { error: { status: 400, message: "Vehicle is required." } };
  }

  if (!destinationName || typeof destinationName !== "string" || !destinationName.trim()) {
    return { error: { status: 400, message: "Destination cannot be empty." } };
  }

  const finalDestination = destinationName.trim();
  if (finalDestination.length > 255) {
    return {
      error: { status: 400, message: "Destination cannot be longer than 255 characters." },
    };
  }

  if (!start || !end) {
    return { error: { status: 400, message: "Start and end times are required." } };
  }

  const startDate = new Date(start);
  const endDate = new Date(end);

  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) {
    return { error: { status: 400, message: "End time must be after start time." } };
  }

  if (!options.skipPastCheck && startDate.getTime() < getPastThreshold()) {
    return { error: { status: 400, message: "Reservation start time cannot be in the past." } };
  }

  const parsedIds = parseVehicleIds(source);
  if (parsedIds.error) {
    return parsedIds;
  }

  const vehicles = [];
  for (const id of parsedIds.ids) {
    const vehicle = await db.vehicle.findByPk(id);
    if (!vehicle) {
      return { error: { status: 404, message: "Vehicle not found." } };
    }
    vehicles.push(vehicle);
  }

  for (const vehicle of vehicles) {
    const conflicts = await findConflicts(
      vehicle.id,
      startDate,
      endDate,
      options.excludeReservationId ?? null
    );
    if (conflicts.length > 0) {
      return {
        error: {
          status: 400,
          message: "The requested vehicle is not available for the selected dates.",
        },
      };
    }
  }

  const parsedDrivers = await resolveDrivers(source);
  if (parsedDrivers.error) {
    return parsedDrivers;
  }
  const drivers = parsedDrivers.drivers;

  if (!options.skipDriverMinimum && drivers.length < vehicles.length) {
    return {
      error: {
        status: 400,
        message:
          vehicles.length === 1
            ? "Assign at least one driver for this vehicle."
            : `Assign at least ${vehicles.length} drivers, one for each vehicle.`,
      },
    };
  }

  for (const driver of drivers) {
    if (driver.record && !vehicles.some((vehicle) => driverCoversVehicle(driver.record, vehicle))) {
      return {
        error: { status: 400, message: "Driver is not approved to drive this vehicle type." },
      };
    }
  }

  for (const vehicle of vehicles) {
    if (drivers.length > 0 && !drivers.some((driver) => driverCoversVehicle(driver.record, vehicle))) {
      return {
        error: {
          status: 400,
          message: "Each vehicle needs a driver approved to drive that vehicle type.",
        },
      };
    }
  }

  const passengerCount = passengers ? parseInt(passengers, 10) : 1;
  const storedPassengers = isNaN(passengerCount) ? 1 : passengerCount;
  const capacity = combinedPassengerCapacity(vehicles);
  if (capacity != null && storedPassengers > capacity) {
    return {
      error: {
        status: 400,
        message:
          vehicles.length === 1
            ? "Passenger count exceeds this vehicle's capacity."
            : "Passenger count exceeds the selected vehicles' capacity.",
      },
    };
  }

  const vehicle = vehicles[0];
  const finalAreaName = (areaName && String(areaName).trim()) || vehicle.areaAssigned || null;

  return {
    value: {
      vehicle,
      vehicles,
      startDate,
      endDate,
      destinationName: finalDestination,
      areaName: finalAreaName,
      passengers: storedPassengers,
      purpose: purpose ? String(purpose).trim() : null,
      drivers: drivers.map((driver) => ({
        driverId: driver.driverId,
        driverName: driver.driverName,
        driverEmail: driver.driverEmail,
      })),
      driverName: drivers.length ? drivers.map((driver) => driver.driverName).join(", ") : null,
      driverEmail: drivers.find((driver) => driver.driverEmail)?.driverEmail || null,
      notes: notes ? String(notes).trim() : null,
    },
  };
}
