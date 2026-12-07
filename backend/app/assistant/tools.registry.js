import { Op } from "sequelize";
import db from "../models/index.js";
import { isAnyAdmin, isAreaAdmin, isSystemAdmin } from "../authorization/roles.js";
import { refreshDriverStatuses } from "../controllers/driver.controller.js";
import { CATEGORIES } from "../controllers/vehicle.controller.js";
import { VEHICLE_STATUSES } from "../models/vehicle.model.js";
import { RESERVATION_STATUSES } from "../models/reservation.model.js";
import { SERVICE_REQUEST_STATUSES } from "../models/serviceRequest.model.js";
import {
  blockedVehicleIdSet,
  canSeeReservation,
  firstOverlapForVehicle,
  refreshReservationStatuses,
  reservationScopeWhere,
  validateReservationInput,
  vehicleDisplayName,
} from "../services/reservationQueries.js";
import {
  toArea,
  toAvailableVehicle,
  toDestination,
  toDriver,
  toEmailSummary,
  toFleetVehicle,
  toMileageLog,
  toServiceLog,
  toServiceRequestSummary,
  toReservationSummary,
} from "./sanitize.js";

const DATE_TIME =
  "ISO 8601 date-time with timezone offset, e.g. 2026-11-20T08:00:00-06:00";

const categoryList = Array.isArray(CATEGORIES) && CATEGORIES.length > 0 ? CATEGORIES : null;

function fail(status, message) {
  return { status, body: { message } };
}

function ok(body) {
  return { status: 200, body };
}

function listMessage(label, values) {
  const last = values[values.length - 1];
  const head = values.slice(0, -1).join(", ");
  return `${label} must be ${head}, or ${last}.`;
}

function parseReservationStatus(value) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  if (!RESERVATION_STATUSES.includes(value)) {
    return { error: listMessage("Status", RESERVATION_STATUSES) };
  }
  return { value };
}

function parseVehicleStatus(value) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  if (!VEHICLE_STATUSES.includes(value)) {
    return { error: listMessage("Status", VEHICLE_STATUSES) };
  }
  return { value };
}

function parseCategory(value) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  if (typeof value !== "string") {
    return {
      error: categoryList
        ? listMessage("Category", categoryList)
        : "Category must be text.",
    };
  }
  if (categoryList && !categoryList.includes(value)) {
    return { error: listMessage("Category", categoryList) };
  }
  return { value };
}

function parseLimit(value) {
  if (value === undefined || value === null || value === "") {
    return { value: 25 };
  }
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(number) || number < 1) {
    return { error: "Limit must be an integer of at least 1." };
  }
  return { value: Math.min(number, 50) };
}

function parsePassengers(value) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(number) || number < 1) {
    return { error: "Passengers must be a positive integer." };
  }
  return { value: number };
}

function parseOrder(value) {
  if (value === undefined || value === null || value === "") {
    return { value: "DESC" };
  }
  if (typeof value !== "string") {
    return { error: "Order must be asc or desc." };
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "asc") {
    return { value: "ASC" };
  }
  if (normalized === "desc") {
    return { value: "DESC" };
  }
  return { error: "Order must be asc or desc." };
}

function parseServiceRequestStatus(value) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  if (!SERVICE_REQUEST_STATUSES.includes(value)) {
    return { error: listMessage("Status", SERVICE_REQUEST_STATUSES) };
  }
  return { value };
}

function parseBound(value, label) {
  if (value === undefined || value === null || value === "") {
    return { value: undefined };
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { error: `${label} must be a valid date-time.` };
  }
  return { value: date };
}

function integerId(value) {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const id = Number(value.trim());
    return id > 0 ? id : null;
  }
  return null;
}

const requestorInclude = [{ model: db.user, as: "requestor", attributes: ["id", "fName", "lName"] }];

async function listReservations(user, args) {
  const scope = reservationScopeWhere(user);
  if (!scope) {
    return fail(403, "You do not have access to this information.");
  }

  await refreshReservationStatuses();

  const status = parseReservationStatus(args.status);
  if (status.error) {
    return fail(400, status.error);
  }
  const from = parseBound(args.from, "from");
  if (from.error) {
    return fail(400, from.error);
  }
  const to = parseBound(args.to, "to");
  if (to.error) {
    return fail(400, to.error);
  }
  if (from.value && to.value && from.value.getTime() > to.value.getTime()) {
    return fail(400, "from must be on or before to.");
  }
  const limit = parseLimit(args.limit);
  if (limit.error) {
    return fail(400, limit.error);
  }
  const sortOrder = parseOrder(args.order);
  if (sortOrder.error) {
    return fail(400, sortOrder.error);
  }

  const where = { ...scope };
  if (status.value) {
    where.status = status.value;
  }
  if (from.value || to.value) {
    where.start = {};
    if (from.value) {
      where.start[Op.gte] = from.value;
    }
    if (to.value) {
      where.start[Op.lte] = to.value;
    }
  }

  const rows = await db.reservation.findAll({
    where,
    include: requestorInclude,
    order: [
      ["start", sortOrder.value],
      ["id", sortOrder.value],
    ],
    limit: limit.value,
  });
  return ok(rows.map(toReservationSummary));
}

async function getReservation(user, args) {
  const id = integerId(args.id);
  if (id == null) {
    return fail(404, "Reservation not found.");
  }
  await refreshReservationStatuses();
  const reservation = await db.reservation.findByPk(id, { include: requestorInclude });
  if (!reservation || !canSeeReservation(user, reservation)) {
    return fail(404, "Reservation not found.");
  }
  return ok(toReservationSummary(reservation));
}

async function checkVehicleAvailability(_user, args) {
  if (args.start == null || args.start === "" || args.end == null || args.end === "") {
    return fail(400, "Start and end times are required.");
  }
  const startDate = new Date(args.start);
  const endDate = new Date(args.end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return fail(400, "End time must be after start time.");
  }

  const category = parseCategory(args.category);
  if (category.error) {
    return fail(400, category.error);
  }
  const passengers = parsePassengers(args.passengers);
  if (passengers.error) {
    return fail(400, passengers.error);
  }

  const where = {
    status: { [Op.notIn]: ["in_repair", "out_of_service"] },
  };
  if (category.value) {
    where.category = category.value;
  }
  if (passengers.value != null) {
    where.passengerCapacity = { [Op.gte]: passengers.value };
  }

  const vehicles = await db.vehicle.findAll({
    where,
    order: [["id", "ASC"]],
  });
  if (vehicles.length === 0) {
    return ok([]);
  }

  const blocked = await blockedVehicleIdSet(startDate, endDate);
  return ok(vehicles.filter((vehicle) => !blocked.has(vehicle.id)).map(toAvailableVehicle));
}

function blockReservation(row) {
  return {
    id: row.id,
    status: row.status,
    start: row.start.toISOString(),
    end: row.end.toISOString(),
    destinationName: row.destinationName,
  };
}

async function explainForVehicle(vehicle, startDate, endDate) {
  const vehicleName = vehicleDisplayName(vehicle);
  if (vehicle.status === "in_repair" || vehicle.status === "out_of_service") {
    return ok({ reason: "status", vehicleName, status: vehicle.status });
  }
  const reservation = await firstOverlapForVehicle(vehicle.id, startDate, endDate);
  if (reservation) {
    return ok({
      reason: "overlap",
      vehicleName,
      reservation: blockReservation(reservation),
    });
  }
  return ok({ reason: "none", vehicleName });
}

async function explainVehicleBlock(_user, args) {
  if (args.start == null || args.start === "" || args.end == null || args.end === "") {
    return fail(400, "Start and end times are required.");
  }
  const startDate = new Date(args.start);
  const endDate = new Date(args.end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return fail(400, "End time must be after start time.");
  }

  const vehicleId = integerId(args.vehicleId);
  const category = parseCategory(args.category);
  if (category.error) {
    return fail(400, category.error);
  }
  if (vehicleId == null && !category.value) {
    return fail(400, "Provide a vehicle id or category.");
  }

  if (vehicleId != null) {
    const vehicle = await db.vehicle.findByPk(vehicleId);
    if (!vehicle) {
      return fail(404, "Vehicle not found.");
    }
    return explainForVehicle(vehicle, startDate, endDate);
  }

  const vehicles = await db.vehicle.findAll({
    where: { category: category.value },
    order: [["id", "ASC"]],
  });
  const statusBlocked = vehicles.find(
    (vehicle) => vehicle.status === "in_repair" || vehicle.status === "out_of_service"
  );
  if (statusBlocked) {
    return explainForVehicle(statusBlocked, startDate, endDate);
  }

  if (vehicles.length === 0) {
    return ok({ reason: "none" });
  }

  const blockedIds = await blockedVehicleIdSet(startDate, endDate);
  const overlapVehicle = vehicles.find((vehicle) => blockedIds.has(vehicle.id));
  if (overlapVehicle) {
    return explainForVehicle(overlapVehicle, startDate, endDate);
  }

  return ok({ reason: "none" });
}

async function listVehicles(_user, args) {
  const category = parseCategory(args.category);
  if (category.error) {
    return fail(400, category.error);
  }
  const status = parseVehicleStatus(args.status);
  if (status.error) {
    return fail(400, status.error);
  }

  const where = {};
  if (category.value) {
    where.category = category.value;
  }
  if (status.value) {
    where.status = status.value;
  }
  const vehicles = await db.vehicle.findAll({
    where,
    order: [
      ["make", "ASC"],
      ["model", "ASC"],
      ["id", "ASC"],
    ],
  });
  return ok(vehicles.map(toFleetVehicle));
}

async function getVehicleRecord(_user, args) {
  const id = integerId(args.id);
  if (id == null) {
    return fail(404, "Vehicle not found.");
  }
  const vehicle = await db.vehicle.findByPk(id);
  if (!vehicle) {
    return fail(404, "Vehicle not found.");
  }
  const mileageLogs = await db.mileageLog.findAll({
    where: { vehicleId: vehicle.id },
    order: [
      ["entryDate", "ASC"],
      ["id", "ASC"],
    ],
  });
  const serviceLogs = await db.serviceLog.findAll({
    where: { vehicleId: vehicle.id },
    order: [
      ["entryDate", "ASC"],
      ["id", "ASC"],
    ],
  });
  const serviceRequests = await db.serviceRequest.findAll({
    where: { vehicleId: vehicle.id },
    include: [
      { model: db.vehicle, as: "vehicle" },
      { model: db.user, as: "requestor", attributes: ["id", "fName", "lName"] },
      { model: db.user, as: "closedBy", attributes: ["id", "fName", "lName"] },
    ],
    order: [
      ["createdAt", "DESC"],
      ["id", "DESC"],
    ],
  });
  return ok({
    ...toFleetVehicle(vehicle),
    mileageLogs: mileageLogs.map(toMileageLog),
    serviceLogs: serviceLogs.map(toServiceLog),
    serviceRequests: serviceRequests.map(toServiceRequestSummary),
  });
}

async function listServiceRequests(user, args) {
  const status = parseServiceRequestStatus(args.status);
  if (status.error) {
    return fail(400, status.error);
  }
  const limit = parseLimit(args.limit);
  if (limit.error) {
    return fail(400, limit.error);
  }

  let vehicleIdFilter = undefined;
  if (args.vehicleId !== undefined && args.vehicleId !== null && args.vehicleId !== "") {
    const parsedId = integerId(args.vehicleId);
    if (parsedId == null) {
      return fail(400, "vehicleId must be a positive integer.");
    }
    vehicleIdFilter = parsedId;
  }

  const where = {};
  if (status.value) {
    where.status = status.value;
  }
  if (vehicleIdFilter != null) {
    where.vehicleId = vehicleIdFilter;
  }

  const vehicleWhere = {};
  if (isAreaAdmin(user)) {
    vehicleWhere.areaAssigned = user.areaName;
  } else if (typeof args.areaName === "string" && args.areaName.trim()) {
    vehicleWhere.areaAssigned = args.areaName.trim();
  }

  const rows = await db.serviceRequest.findAll({
    where,
    include: [
      {
        model: db.vehicle,
        as: "vehicle",
        ...(Object.keys(vehicleWhere).length > 0 ? { where: vehicleWhere, required: true } : {}),
      },
      { model: db.user, as: "requestor", attributes: ["id", "fName", "lName"] },
      { model: db.user, as: "closedBy", attributes: ["id", "fName", "lName"] },
    ],
    order: [
      ["createdAt", "DESC"],
      ["id", "DESC"],
    ],
  });

  const sorted = [...rows].sort((a, b) => {
    const aOpen = (a.status || "open") === "open";
    const bOpen = (b.status || "open") === "open";
    if (aOpen !== bOpen) {
      return aOpen ? -1 : 1;
    }
    return 0;
  });

  return ok(sorted.slice(0, limit.value).map(toServiceRequestSummary));
}

async function listDrivers(user) {
  await refreshDriverStatuses();
  const where = isAnyAdmin(user) ? {} : { status: "valid" };
  const drivers = await db.driver.findAll({
    where,
    order: [
      ["lastName", "ASC"],
      ["firstName", "ASC"],
      ["id", "ASC"],
    ],
  });
  return ok(drivers.map(toDriver));
}

async function listDestinations() {
  const destinations = await db.destination.findAll({
    order: [
      ["name", "ASC"],
      ["city", "ASC"],
      ["id", "ASC"],
    ],
  });
  return ok(destinations.map(toDestination));
}

async function listAreas() {
  const areas = await db.area.findAll({
    order: [
      ["name", "ASC"],
      ["id", "ASC"],
    ],
  });
  const admins = await db.user.findAll({
    where: { role: "area_admin" },
    attributes: ["id", "fName", "lName", "email", "areaId"],
    order: [
      ["lName", "ASC"],
      ["fName", "ASC"],
      ["id", "ASC"],
    ],
  });
  return ok(
    areas.map((area) =>
      toArea(
        area,
        admins
          .filter((admin) => admin.areaId === area.id)
          .map((admin) => ({
            id: admin.id,
            fName: admin.fName,
            lName: admin.lName,
            email: admin.email,
          }))
      )
    )
  );
}

async function listReservationEmails(user, args) {
  const id = integerId(args.reservationId);
  if (id == null) {
    return fail(404, "Reservation not found.");
  }
  const reservation = await db.reservation.findByPk(id);
  if (!reservation || !canSeeReservation(user, reservation)) {
    return fail(404, "Reservation not found.");
  }
  const rows = await db.email.findAll({
    where: { reservationId: reservation.id },
    order: [
      ["sentAt", "ASC"],
      ["id", "ASC"],
    ],
  });
  return ok(rows.map(toEmailSummary));
}

async function draftReservation(_user, args) {
  const validated = await validateReservationInput(args);
  if (validated.error) {
    return fail(400, validated.error.message);
  }

  const value = validated.value;
  if (value.vehicle.status === "in_repair" || value.vehicle.status === "out_of_service") {
    return fail(400, "This vehicle is not available for reservation.");
  }
  if (value.vehicle.passengerCapacity != null && value.passengers > value.vehicle.passengerCapacity) {
    return fail(400, "Passenger count exceeds this vehicle's capacity.");
  }

  return ok({
    draft: {
      vehicleId: value.vehicle.id,
      vehicleName: vehicleDisplayName(value.vehicle),
      destinationName: value.destinationName,
      start: value.startDate.toISOString(),
      end: value.endDate.toISOString(),
      areaName: value.areaName,
      passengers: value.passengers,
      driverName: value.driverName,
      driverEmail: value.driverEmail,
      purpose: value.purpose,
      notes: value.notes,
    },
  });
}

function objectSchema(properties, required = []) {
  return {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

function dateTimeProperty(description) {
  return { type: "string", description: `${description} ${DATE_TIME}` };
}

const emptyParameters = objectSchema({});

export const TOOLS = [
  {
    name: "list_reservations",
    description:
      "List reservations this caller can already open. A requestor sees only their own rows, an area admin sees their area, and a system admin sees every area. Use this for existing trips, pending approvals, weekly schedules, and who booked. Pass order 'asc' for soonest-to-latest (matching the Management page pending queue and weekly schedule), or 'desc' (default) for newest first. Filter with status when they name one. Denied, cancelled, and completed rows are not upcoming; in_progress rows are currently underway. A pending row whose end is already past is still pending; say the trip time has passed.",
    parameters: objectSchema({
      status: {
        type: "string",
        enum: [...RESERVATION_STATUSES],
        description: "Keep only this reservation status.",
      },
      from: dateTimeProperty("Include reservations whose start is on or after this time."),
      to: dateTimeProperty("Include reservations whose start is on or before this time."),
      order: {
        type: "string",
        enum: ["asc", "desc"],
        description: "Sort order by start time: 'asc' (soonest first) or 'desc' (newest first, default).",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        description: "Maximum number of rows. Defaults to 25. Values above 50 are treated as 50.",
      },
    }),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: listReservations,
  },
  {
    name: "get_reservation",
    description:
      "Fetch one reservation by id when the caller is allowed to see it. Returns the same fields as list_reservations. Use this when a list row is not enough detail.",
    parameters: objectSchema(
      {
        id: { type: "integer", description: "Reservation id." },
      },
      ["id"]
    ),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: getReservation,
  },
  {
    name: "check_vehicle_availability",
    description:
      "List vehicles free to book in a specific window. Omits vehicles that are in repair, out of service, or have a pending, approved, or in_progress reservation overlapping the window. A checked_out vehicle can still be free in that window. Denied, cancelled, and completed reservations do not block it. One blocked vehicle does not mean the whole category is unavailable. If passengers is set, a vehicle with fewer seats is not a match. Ask for the window when it is missing. Do not use this for a fleet count or a color, plate, or VIN question. This is the only vehicle list a requestor may see.",
    parameters: objectSchema(
      {
        start: dateTimeProperty("Window start, inclusive."),
        end: dateTimeProperty("Window end, exclusive."),
        category: {
          type: "string",
          enum: categoryList ? [...categoryList] : undefined,
          description: "Keep only this vehicle category.",
        },
        passengers: {
          type: "integer",
          minimum: 1,
          description: "Keep vehicles whose passenger capacity is at least this number.",
        },
      },
      ["start", "end"]
    ),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: checkVehicleAvailability,
  },
  {
    name: "explain_vehicle_block",
    description:
      "Explain why one vehicle, or a category with nothing free, is not free in a window. Returns repair or out-of-service status or the single overlapping pending, approved, or in_progress reservation. A status result is about that one vehicle. Check availability before saying every vehicle of the category is blocked. Does not list the fleet.",
    parameters: objectSchema(
      {
        start: dateTimeProperty("Window start, inclusive."),
        end: dateTimeProperty("Window end, exclusive."),
        vehicleId: { type: "integer", description: "Vehicle id to explain." },
        category: {
          type: "string",
          enum: categoryList ? [...categoryList] : undefined,
          description: "Explain blocking within this vehicle category.",
        },
      },
      ["start", "end"]
    ),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: explainVehicleBlock,
  },
  {
    name: "list_vehicles",
    description:
      "List the whole fleet for an administrator or maintenance user, with the same fields as the vehicle screen: status, color, make, model, year, VIN, plate, purchase date, capacity, and area. Status available is the Available label in the vehicle menu. checked_out is out right now. in_repair and out_of_service are not bookable; do not call them available, and mention out of service separately from in repair. Use this for how many vehicles are available and for color or catalog questions. Do not ask for a trip time. VINs are included because this role can see them.",
    parameters: objectSchema({
      category: {
        type: "string",
        enum: categoryList ? [...categoryList] : undefined,
        description: "Keep only this vehicle category.",
      },
      status: {
        type: "string",
        enum: [...VEHICLE_STATUSES],
        description: "Keep only this vehicle status.",
      },
    }),
    allowedRoles: ["area_admin", "maintenance", "system_admin"],
    handler: listVehicles,
  },
  {
    name: "get_vehicle",
    description:
      "Fetch one vehicle the caller can open on the vehicle or management screen, including its mileage log, service log, and service requests. Use this for mileage, service history, open service requests, or one vehicle's full record.",
    parameters: objectSchema(
      {
        id: { type: "integer", description: "Vehicle id from list_vehicles." },
      },
      ["id"]
    ),
    allowedRoles: ["area_admin", "maintenance", "system_admin"],
    handler: getVehicleRecord,
  },
  {
    name: "list_service_requests",
    description:
      "List vehicle service requests shown on the Management page Maintenance tab, including request summary, details, status (open or closed), maintenance notes, vehicle name, areaAssigned, vehicleStatus, requestorName, and closure info. Maintenance and system admins see all areas; an area admin sees only vehicles assigned to their area.",
    parameters: objectSchema({
      status: {
        type: "string",
        enum: [...SERVICE_REQUEST_STATUSES],
        description: "Keep only open or closed service requests.",
      },
      vehicleId: {
        type: "integer",
        description: "Keep only service requests for this vehicle id.",
      },
      areaName: {
        type: "string",
        description: "Optional area filter (ignored for area admins, who are always scoped to their own area).",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        description: "Maximum number of rows. Defaults to 25. Values above 50 are treated as 50.",
      },
    }),
    allowedRoles: ["area_admin", "maintenance", "system_admin"],
    handler: listServiceRequests,
  },
  {
    name: "list_drivers",
    description:
      "List drivers the caller may see on the driver screen, including license, insurance, approval dates, status, and approvedCategories. A driver is eligible for a category only when approvedCategories includes it, status is valid, and driverLicenseExpDate is today or later. Status expired means not eligible: say they are expired instead of listing them as able to drive. A license date before today means the license is expired. Do not name a driver who is not in the result. Administrators see every driver and status. Requestors and maintenance see valid drivers only.",
    parameters: emptyParameters,
    allowedRoles: ["requestor", "area_admin", "maintenance", "system_admin"],
    handler: listDrivers,
  },
  {
    name: "list_destinations",
    description:
      "List every destination in the catalog, with address fields. Use this to answer where a trip can go. Do not pick a destination for the user.",
    parameters: emptyParameters,
    allowedRoles: ["requestor", "area_admin", "maintenance", "system_admin"],
    handler: listDestinations,
  },
  {
    name: "list_areas",
    description:
      "List areas for a system administrator, including logo, notification email, and assigned area admins.",
    parameters: emptyParameters,
    allowedRoles: ["system_admin"],
    handler: listAreas,
  },
  {
    name: "list_reservation_emails",
    description:
      "List the email notices for one reservation the caller can see, including recipient, subject, body, status, and error. Use this to answer whether a notice was sent and what it said.",
    parameters: objectSchema(
      {
        reservationId: { type: "integer", description: "Reservation id." },
      },
      ["reservationId"]
    ),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: listReservationEmails,
  },
  {
    name: "draft_reservation",
    description:
      "Check trip details and return a reservation draft without saving it. Do not call this from a chat message. The trip form collects the destination, vehicle type, passengers, and window, and the user confirms in the app. Never creates, approves, denies, or cancels a reservation.",
    parameters: objectSchema(
      {
        vehicleId: { type: "integer", description: "Vehicle id from check_vehicle_availability." },
        destinationName: { type: "string", description: "Destination name, at most 255 characters." },
        start: dateTimeProperty("Trip start."),
        end: dateTimeProperty("Trip end."),
        areaName: {
          type: "string",
          description: "Area name. Defaults to the vehicle's assigned area when omitted.",
        },
        passengers: {
          type: "integer",
          minimum: 1,
          description: "Passenger count. Defaults to 1 when omitted.",
        },
        driverName: { type: "string", description: "Optional driver name." },
        driverEmail: { type: "string", description: "Optional driver email." },
        purpose: { type: "string", description: "Optional purpose." },
        notes: { type: "string", description: "Optional notes." },
      },
      ["vehicleId", "destinationName", "start", "end"]
    ),
    allowedRoles: ["requestor", "area_admin", "system_admin"],
    handler: draftReservation,
  },
];

export function findTool(name) {
  return TOOLS.find((tool) => tool.name === name) ?? null;
}

export function isToolAllowed(tool, user) {
  if (!tool || !user) {
    return false;
  }
  const role = isSystemAdmin(user) ? "system_admin" : user.role;
  return tool.allowedRoles.includes(role);
}

export function manifestForRole(user) {
  return TOOLS.filter((tool) => isToolAllowed(tool, user)).map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));
}
