import { Op } from "sequelize";
import db from "../models/index.js";
import { isSystemAdmin } from "../authorization/roles.js";

/** Test clock used for time-sensitive checks in NODE_ENV=test; otherwise wall-clock now. */
export function getCurrentTime() {
  return process.env.NODE_ENV === "test"
    ? new Date("2026-10-28T00:00:00Z")
    : new Date();
}

/** Feature 6 past-start threshold. Tests use a fixed clock; otherwise now minus 60 seconds. */
export function getPastThreshold() {
  const now = getCurrentTime();
  return process.env.NODE_ENV === "test"
    ? now.getTime()
    : now.getTime() - 60000;
}

/**
 * Pure status derivation at `now`.
 * Pending reservations become cancelled once their start time has passed.
 * Approved reservations become in_progress at start and completed at end.
 * Denied, cancelled, and completed reservations are unchanged.
 */
export function statusForReservationWindow(reservation, now = getCurrentTime()) {
  const current = reservation?.status;
  if (current !== "approved" && current !== "in_progress" && current !== "pending") {
    return current;
  }

  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const startMs = new Date(reservation.start).getTime();
  const endMs = new Date(reservation.end).getTime();
  if (Number.isNaN(nowMs) || Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return current;
  }

  if (current === "pending") {
    return nowMs >= startMs ? "cancelled" : current;
  }

  if (nowMs >= endMs) {
    return "completed";
  }
  if (current === "approved" && nowMs >= startMs) {
    return "in_progress";
  }
  return current;
}

/**
 * Advance reservation statuses whose start or end time has passed.
 * A pending reservation is cancelled when now is at or after its start.
 * Denied, cancelled, and already completed reservations are left untouched.
 */
export async function refreshReservationStatuses(now = getCurrentTime()) {
  const candidates = await db.reservation.findAll({
    where: {
      status: { [Op.in]: ["pending", "approved", "in_progress"] },
    },
  });

  let updated = 0;
  for (const reservation of candidates) {
    const nextStatus = statusForReservationWindow(reservation, now);
    if (nextStatus && nextStatus !== reservation.status) {
      await reservation.update({ status: nextStatus });
      updated += 1;
    }
  }
  return updated;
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

export function reservationAssignmentIncludes() {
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

/** Active (pending, approved, or in_progress) reservations whose window overlaps [start, end). */
export async function activeReservationsDuring(startDate, endDate, excludeReservationId = null) {
  await refreshReservationStatuses();
  const where = {
    status: { [Op.in]: ["pending", "approved", "in_progress"] },
  };
  if (excludeReservationId != null) {
    where.id = { [Op.ne]: excludeReservationId };
  }

  const rows = await db.reservation.findAll({
    where,
    include: reservationAssignmentIncludes(),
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

/** Active (pending, approved, or in_progress) reservations on the vehicle that overlap [start, end). */
export async function findConflicts(vehicleId, startDate, endDate, excludeReservationId = null) {
  const target = Number(vehicleId);
  const overlapping = await activeReservationsDuring(startDate, endDate, excludeReservationId);
  return overlapping.filter((reservation) => vehicleIdsOnReservation(reservation).has(target));
}

export const UNAVAILABLE_VEHICLE_STATUSES = ["in_repair", "out_of_service"];

export function isVehicleStatusUnavailable(status) {
  return UNAVAILABLE_VEHICLE_STATUSES.includes(String(status || "").trim().toLowerCase());
}

export async function blockedVehicleIdSet(startDate, endDate, excludeReservationId = null) {
  const overlapping = await activeReservationsDuring(startDate, endDate, excludeReservationId);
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

export function presentReservation(reservation) {
  const json = typeof reservation.toJSON === "function" ? reservation.toJSON() : { ...reservation };
  const assigned = [...(json.assignedVehicles || [])].sort((left, right) => left.id - right.id);
  json.vehicles = assigned.length
    ? assigned.map((row) => ({ id: row.vehicleId, name: row.vehicleName }))
    : [{ id: json.vehicleId, name: json.vehicleName }];
  const assignedDrivers = [...(json.assignedDrivers || [])].sort((left, right) => left.id - right.id);
  if (assignedDrivers.length) {
    json.drivers = assignedDrivers.map((row) => ({
      id: row.driverId,
      name: row.driverName,
      email: row.driverEmail,
    }));
  } else if (json.driverName) {
    json.drivers = [{ id: null, name: json.driverName, email: json.driverEmail ?? null }];
  } else {
    json.drivers = [];
  }
  delete json.assignedVehicles;
  delete json.assignedDrivers;
  return json;
}

export async function loadReservation(id) {
  return db.reservation.findByPk(id, { include: reservationAssignmentIncludes() });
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
  const names = drivers.map((driver) => driver.name).filter(Boolean);
  const emails = drivers.map((driver) => driver.email).filter(Boolean);
  const joinedNames = names.join(", ");
  const joinedEmails = emails.join(", ");
  if (joinedNames.length > 500 || joinedEmails.length > 255) {
    return { error: { status: 400, message: "Too many drivers for one reservation." } };
  }

  await db.sequelize.transaction(async (transaction) => {
    await db.reservationDriver.destroy({
      where: { reservationId: reservation.id },
      transaction,
    });
    if (drivers.length > 0) {
      await db.reservationDriver.bulkCreate(
        drivers.map((driver) => ({
          reservationId: reservation.id,
          driverId: driver.id,
          driverName: String(driver.name || "Driver").slice(0, 100),
          driverEmail: driver.email,
        })),
        { transaction }
      );
    }
    reservation.driverName = joinedNames || null;
    reservation.driverEmail = joinedEmails || null;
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

async function findDriverByName(name) {
  const trimmedName = String(name || "").trim().toLowerCase();
  if (!trimmedName) {
    return null;
  }
  const allDrivers = await db.driver.findAll();
  return (
    allDrivers.find((candidate) => {
      const full = `${candidate.firstName} ${candidate.lastName}`.toLowerCase();
      return (
        full === trimmedName ||
        candidate.firstName.toLowerCase() === trimmedName ||
        candidate.lastName.toLowerCase() === trimmedName
      );
    }) || null
  );
}

function driverCategoryError(driver, vehicles) {
  if (!driver?.approvedCategories) {
    return null;
  }
  const approvedCategories = driver.approvedCategories
    .split(",")
    .map((category) => category.trim().toLowerCase());
  for (const vehicle of vehicles) {
    const vehicleCategory = (vehicle.category || "").trim().toLowerCase();
    if (!approvedCategories.includes(vehicleCategory)) {
      return { error: { status: 400, message: "Driver is not approved to drive this vehicle type." } };
    }
  }
  return null;
}

function emailsFromInput(value) {
  if (value == null || value === "") {
    return [];
  }
  return String(value)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

async function resolveReservationDrivers(source, vehicles) {
  const selections = [];
  if (Array.isArray(source.driverIds)) {
    const emails = emailsFromInput(source.driverEmail);
    let emailIndex = 0;
    for (const item of source.driverIds) {
      if (item == null || item === "" || item === 0) {
        continue;
      }
      const id = typeof item === "number" ? item : Number(item);
      if (!Number.isInteger(id) || id <= 0) {
        return { error: { status: 404, message: "Driver not found." } };
      }
      if (!selections.some((row) => row.id === id)) {
        selections.push({ id, email: emails[emailIndex] || "" });
        emailIndex += 1;
      }
    }
  } else if (source.driverId || source.driverName || source.driverEmail) {
    const id = source.driverId ? Number(source.driverId) : null;
    if (source.driverId && (!Number.isInteger(id) || id <= 0)) {
      return { error: { status: 404, message: "Driver not found." } };
    }
    selections.push({
      id,
      name: source.driverName ? String(source.driverName).trim() : "",
      email: source.driverEmail ? String(source.driverEmail).trim() : "",
    });
  }

  const drivers = [];
  for (const selection of selections) {
    let record = null;
    if (selection.id) {
      record = await db.driver.findByPk(selection.id);
      if (!record) {
        return { error: { status: 404, message: "Driver not found." } };
      }
    } else if (selection.name) {
      record = await findDriverByName(selection.name);
    }

    if (record?.status === "expired") {
      return { error: { status: 400, message: "This driver is expired." } };
    }

    const categoryError = driverCategoryError(record, vehicles);
    if (categoryError) {
      return categoryError;
    }

    const name = record
      ? `${record.firstName} ${record.lastName}`.trim()
      : selection.name || "";
    const email = selection.email || "";
    if (!name && !email) {
      continue;
    }
    drivers.push({
      id: record?.id ?? null,
      name: name || null,
      email: email || null,
    });
  }

  return { drivers };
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

/**
 * Feature 6 create checks, in the same order, plus the 255-character destination limit.
 * Unknown vehicles stay status 404 so createReservation can keep that response.
 * `vehicleIds` accepts more than one vehicle on the same reservation.
 * `excludeReservationId` keeps a vehicle change from conflicting with itself.
 * `skipPastCheck` is for an admin reassigning vehicles on a trip that has already started.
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
    if (isVehicleStatusUnavailable(vehicle.status)) {
      return {
        error: {
          status: 400,
          message: "This vehicle is not available for reservation.",
        },
      };
    }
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

  const resolvedDrivers = await resolveReservationDrivers(source, vehicles);
  if (resolvedDrivers.error) {
    return resolvedDrivers;
  }
  const drivers = resolvedDrivers.drivers;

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
      drivers,
      driverName: drivers.map((driver) => driver.name).filter(Boolean).join(", ") || null,
      driverEmail: drivers.map((driver) => driver.email).filter(Boolean).join(", ") || null,
      notes: notes ? String(notes).trim() : null,
    },
  };
}
