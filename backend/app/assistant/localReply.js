import { isSystemAdmin } from "../authorization/roles.js";
import { findTool, isToolAllowed } from "./tools.registry.js";

const TIME_ZONE = "America/Chicago";
const TABLE_LIMIT = 8;

const BOOK_FORM_REPLY =
  "Fill in Destination, Vehicle type, and Passengers on the trip form to book a trip.";

const MAINTENANCE_PENDING_REPLY =
  "Booked trips and reservations are not available to maintenance in the assistant.";

const REQUESTOR_SERVICE_REPLY =
  "Open service requests and maintenance queues are visible to administrators and maintenance on the Management page.";

const CHIP_HANDLERS = [
  { chip: "what's still pending", run: handlePending },
  { chip: "what's on the schedule this week", run: handleWeeklySchedule },
  { chip: "what service requests are open", run: handleOpenServiceRequests },
  { chip: "which vehicles need servicing", run: handleOpenServiceRequests },
  { chip: "which vehicles are available", run: handleAvailableVehicles },
  { chip: "which vehicles are in repair", run: handleInRepairVehicles },
  { chip: "who are the valid drivers", run: handleDrivers },
  { chip: "list the destinations", run: handleDestinations },
  { chip: "where can i go", run: handleDestinations },
  { chip: "who can drive a van", run: handleVanDrivers },
  { chip: "what's free tomorrow from 8am to noon", run: handleFreeTomorrowMorning },
  { chip: "i want to make a reservation", run: handleBookForm },
];

function normalizeChipText(text) {
  let value = text.trim().toLowerCase();
  value = value.replace(/['']/g, "'");
  value = value.replace(/[.!?]+$/g, "").trim();
  return value;
}

function latestUserText(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "user" && typeof message.content === "string") {
      return message.content;
    }
  }
  return "";
}

function effectiveRole(user) {
  return isSystemAdmin(user) ? "system_admin" : user?.role;
}

async function runAllowedTool(user, toolName, args) {
  const tool = findTool(toolName);
  if (!tool || !isToolAllowed(tool, user)) {
    return { allowed: false };
  }
  const result = await tool.handler(user, args ?? {});
  if (result.status !== 200) {
    const message =
      typeof result.body?.message === "string"
        ? result.body.message
        : "The tool failed.";
    return { allowed: true, error: message };
  }
  return { allowed: true, data: result.body };
}

function chicagoYmd(instant) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function chicagoOffsetForInstant(instant) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    timeZoneName: "shortOffset",
  }).formatToParts(instant);
  const name = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT-6";
  if (name === "GMT-6" || name === "CST") {
    return "-06:00";
  }
  if (name === "GMT-5" || name === "CDT") {
    return "-05:00";
  }
  const match = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i);
  if (match) {
    const hours = match[2].padStart(2, "0");
    const minutes = match[3] ?? "00";
    return `${match[1]}${hours}:${minutes}`;
  }
  return "-06:00";
}

function chicagoWallIso(ymd, hour, minute, second) {
  const probe = new Date(`${ymd}T12:00:00.000Z`);
  const offset = chicagoOffsetForInstant(probe);
  const pad = (n) => String(n).padStart(2, "0");
  return `${ymd}T${pad(hour)}:${pad(minute)}:${pad(second)}${offset}`;
}

function tomorrowChicagoYmd(now) {
  const today = chicagoYmd(now);
  const noonIso = chicagoWallIso(today, 12, 0, 0);
  const next = new Date(noonIso);
  next.setUTCDate(next.getUTCDate() + 1);
  return chicagoYmd(next);
}

function tomorrowMorningWindow(now) {
  const ymd = tomorrowChicagoYmd(now);
  return {
    start: chicagoWallIso(ymd, 8, 0, 0),
    end: chicagoWallIso(ymd, 12, 0, 0),
  };
}

function formatChicagoStart(value) {
  if (value == null || value === "") {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function escapeCell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function markdownTable(headers, rows) {
  if (rows.length === 0) {
    return "";
  }
  const shown = rows.slice(0, TABLE_LIMIT);
  const head = `| ${headers.join(" | ")} |`;
  const divider = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = shown.map((row) => `| ${row.map(escapeCell).join(" | ")} |`).join("\n");
  const table = `${head}\n${divider}\n${body}`;
  if (rows.length > TABLE_LIMIT) {
    return `${table}\n\nShowing ${TABLE_LIMIT} of ${rows.length}.`;
  }
  return table;
}

function countSentence(label, count) {
  const noun = count === 1 ? label.replace(/s$/, "") : label;
  return `${count} ${noun}.`;
}

function tripHasPassed(row, now) {
  const end = new Date(row?.end);
  if (Number.isNaN(end.getTime())) {
    return false;
  }
  const clock = now instanceof Date ? now : new Date();
  return end.getTime() <= clock.getTime();
}

function formatReservations(rows, now, capped) {
  const list = Array.isArray(rows) ? rows : [];
  const ahead = [];
  const past = [];
  for (const row of list) {
    if (tripHasPassed(row, now)) {
      past.push(row);
    } else {
      ahead.push(row);
    }
  }
  const noun = ahead.length === 1 ? "reservation" : "reservations";
  const parts = [`${ahead.length} pending ${noun} still ahead.`];
  if (ahead.length > 0) {
    parts.push(
      markdownTable(
        ["status", "vehicle", "destination", "start"],
        ahead.map((row) => [
          row.status,
          row.vehicleName,
          row.destinationName,
          formatChicagoStart(row.start),
        ])
      )
    );
  }
  if (past.length > 0) {
    const names = past
      .map((row) => `${row.vehicleName} to ${row.destinationName}`)
      .join(", ");
    parts.push(`Still pending, but the trip time has passed: ${names}.`);
  }
  if (capped) {
    parts.push("At least 50 pending reservations match. There may be more.");
  }
  return parts.join("\n\n");
}

function formatVehicles(rows, statusLabel) {
  const list = Array.isArray(rows) ? rows : [];
  const intro = countSentence(
    statusLabel ? `${statusLabel} vehicles` : "vehicles",
    list.length
  );
  if (list.length === 0) {
    return intro;
  }
  const table = markdownTable(
    ["name", "status", "passengers", "area"],
    list.map((row) => [
      row.name,
      row.status ?? row.category ?? "",
      row.passengerCapacity,
      row.areaAssigned,
    ])
  );
  return `${intro}\n\n${table}`;
}

function formatAvailability(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const intro = countSentence("vehicles free in that window", list.length);
  if (list.length === 0) {
    return intro;
  }
  const table = markdownTable(
    ["name", "category", "passengers", "area"],
    list.map((row) => [
      row.name,
      row.category,
      row.passengerCapacity,
      row.areaAssigned,
    ])
  );
  return `${intro}\n\n${table}`;
}

function formatDestinations(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const intro = countSentence("destinations", list.length);
  if (list.length === 0) {
    return intro;
  }
  const table = markdownTable(
    ["name", "city"],
    list.map((row) => [row.name, row.city])
  );
  return `${intro}\n\n${table}`;
}

function categoryNames(raw) {
  if (!raw) {
    return [];
  }
  const parts =
    typeof raw === "string"
      ? raw.split(",")
      : Array.isArray(raw)
        ? raw
        : [];
  return parts.map((part) => String(part).trim().toLowerCase()).filter(Boolean);
}

function hasCategory(row, category) {
  return categoryNames(row.approvedCategories).includes(category.toLowerCase());
}

function licenseIsExpired(row, todayYmd) {
  const raw = row?.driverLicenseExpDate;
  if (typeof raw !== "string") {
    return false;
  }
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) {
    return false;
  }
  return match[1] < todayYmd;
}

function ineligibility(row, todayYmd) {
  if (String(row?.status ?? "").trim().toLowerCase() === "expired") {
    return "expired";
  }
  if (licenseIsExpired(row, todayYmd)) {
    return "license expired";
  }
  return null;
}

function splitByEligibility(rows, todayYmd, category) {
  const list = Array.isArray(rows) ? rows : [];
  const eligible = [];
  const blocked = [];
  for (const row of list) {
    if (category && !hasCategory(row, category)) {
      continue;
    }
    const reason = ineligibility(row, todayYmd);
    if (reason) {
      blocked.push({ name: row.name, reason });
    } else {
      eligible.push(row);
    }
  }
  return { eligible, blocked };
}

function blockedSentence(blocked) {
  if (blocked.length === 0) {
    return "";
  }
  const names = blocked.map((row) => `${row.name} (${row.reason})`).join(", ");
  return `Not eligible: ${names}.`;
}

function formatCategoryDrivers(rows, category, now) {
  const today = chicagoYmd(now instanceof Date ? now : new Date());
  const { eligible, blocked } = splitByEligibility(rows, today, category);
  const noun = eligible.length === 1 ? "driver" : "drivers";
  const intro = `${eligible.length} ${noun} can drive a ${category}.`;
  const parts = [intro];
  if (eligible.length > 0) {
    parts.push(
      markdownTable(
        ["name"],
        eligible.map((row) => [row.name])
      )
    );
  }
  const excluded = blockedSentence(blocked);
  if (excluded) {
    parts.push(excluded);
  }
  return parts.join("\n\n");
}

function formatDrivers(rows, now) {
  const today = chicagoYmd(now instanceof Date ? now : new Date());
  const { eligible, blocked } = splitByEligibility(rows, today);
  const noun = eligible.length === 1 ? "driver" : "drivers";
  const parts = [`${eligible.length} valid ${noun}.`];
  if (eligible.length > 0) {
    parts.push(
      markdownTable(
        ["name"],
        eligible.map((row) => [row.name])
      )
    );
  }
  const excluded = blockedSentence(blocked);
  if (excluded) {
    parts.push(excluded);
  }
  return parts.join("\n\n");
}

async function handlePending(user, now) {
  if (effectiveRole(user) === "maintenance") {
    return MAINTENANCE_PENDING_REPLY;
  }
  const outcome = await runAllowedTool(user, "list_reservations", {
    status: "pending",
    order: "asc",
    limit: 50,
  });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  const rows = Array.isArray(outcome.data) ? outcome.data : [];
  return formatReservations(rows, now, rows.length >= 50);
}

function currentWeekBoundsChicago(now) {
  const clock = now instanceof Date ? now : new Date();
  const ymd = chicagoYmd(clock);
  const [year, month, day] = ymd.split("-").map(Number);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const sundayUtc = new Date(Date.UTC(year, month - 1, day - utcDay));
  const saturdayUtc = new Date(Date.UTC(year, month - 1, day - utcDay + 6));
  const pad = (n) => String(n).padStart(2, "0");
  const startYmd = `${sundayUtc.getUTCFullYear()}-${pad(sundayUtc.getUTCMonth() + 1)}-${pad(sundayUtc.getUTCDate())}`;
  const endYmd = `${saturdayUtc.getUTCFullYear()}-${pad(saturdayUtc.getUTCMonth() + 1)}-${pad(saturdayUtc.getUTCDate())}`;
  return {
    startMs: new Date(chicagoWallIso(startYmd, 0, 0, 0)).getTime(),
    endMs: new Date(chicagoWallIso(endYmd, 23, 59, 59)).getTime(),
  };
}

async function handleWeeklySchedule(user, now) {
  if (effectiveRole(user) === "maintenance") {
    return MAINTENANCE_PENDING_REPLY;
  }
  const outcome = await runAllowedTool(user, "list_reservations", {
    order: "asc",
    limit: 50,
  });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  const { startMs, endMs } = currentWeekBoundsChicago(now);
  const rows = (Array.isArray(outcome.data) ? outcome.data : []).filter((row) => {
    if (
      row.status !== "pending" &&
      row.status !== "approved" &&
      row.status !== "in_progress" &&
      row.status !== "completed"
    ) {
      return false;
    }
    const rStart = new Date(row.start).getTime();
    const rEnd = new Date(row.end).getTime();
    return !Number.isNaN(rStart) && !Number.isNaN(rEnd) && rStart <= endMs && rEnd >= startMs;
  });

  const noun = rows.length === 1 ? "reservation" : "reservations";
  const intro = `${rows.length} active ${noun} on this week's schedule.`;
  if (rows.length === 0) {
    return intro;
  }
  const table = markdownTable(
    ["status", "vehicle", "destination", "start"],
    rows.map((row) => [
      row.status,
      row.vehicleName,
      row.destinationName,
      formatChicagoStart(row.start),
    ])
  );
  return `${intro}\n\n${table}`;
}

async function handleOpenServiceRequests(user) {
  if (effectiveRole(user) === "requestor") {
    return REQUESTOR_SERVICE_REPLY;
  }
  const outcome = await runAllowedTool(user, "list_service_requests", {
    status: "open",
    limit: 50,
  });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  const rows = Array.isArray(outcome.data) ? outcome.data : [];
  const noun = rows.length === 1 ? "open service request" : "open service requests";
  const parts = [`${rows.length} ${noun}.`];
  if (rows.length > 0) {
    parts.push(
      markdownTable(
        ["vehicle", "area", "request", "notes"],
        rows.map((row) => [
          row.vehicleName || `Vehicle #${row.vehicleId}`,
          row.areaAssigned || "",
          row.request,
          row.notes || "—",
        ])
      )
    );
  }
  return parts.join("\n\n");
}

async function handleAvailableVehicles(user) {
  const outcome = await runAllowedTool(user, "list_vehicles", { status: "available" });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatVehicles(outcome.data, "available");
}

async function handleInRepairVehicles(user) {
  const repair = await runAllowedTool(user, "list_vehicles", { status: "in_repair" });
  if (!repair.allowed) {
    return null;
  }
  if (repair.error) {
    return repair.error;
  }
  const repairText = formatVehicles(repair.data, "in repair");
  const out = await runAllowedTool(user, "list_vehicles", { status: "out_of_service" });
  if (!out.allowed || out.error) {
    return repairText;
  }
  const outList = Array.isArray(out.data) ? out.data : [];
  if (outList.length === 0) {
    return repairText;
  }
  return `${repairText}\n\nAlso not bookable:\n\n${formatVehicles(outList, "out of service")}`;
}

async function handleDrivers(user, now) {
  const outcome = await runAllowedTool(user, "list_drivers", {});
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatDrivers(outcome.data, now);
}

async function handleDestinations(user) {
  const outcome = await runAllowedTool(user, "list_destinations", {});
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatDestinations(outcome.data);
}

function canonicalCategory(raw) {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/s$/, "");
  if (value === "golf cart") {
    return "Golf Cart";
  }
  if (value === "van" || value === "car" || value === "truck") {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  return null;
}

function parseDriveCategory(text) {
  const match = text.match(
    /\b(?:who can drive|who is eligible to drive|which drivers can drive|which drivers are approved (?:for|to drive)|who is approved to drive)\b[\s\S]{0,40}\b(golf carts?|vans?|cars?|trucks?)\b/i
  );
  if (!match) {
    return null;
  }
  return canonicalCategory(match[1]);
}

async function handleCategoryDrivers(user, category, now) {
  const outcome = await runAllowedTool(user, "list_drivers", {});
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatCategoryDrivers(outcome.data, category, now);
}

async function handleVanDrivers(user, now) {
  return handleCategoryDrivers(user, "Van", now);
}

async function handleFreeTomorrowMorning(user, now) {
  const window = tomorrowMorningWindow(now);
  const outcome = await runAllowedTool(user, "check_vehicle_availability", window);
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatAvailability(outcome.data);
}

function handleBookForm(user) {
  if (effectiveRole(user) === "maintenance") {
    return null;
  }
  return BOOK_FORM_REPLY;
}

function parseCategoryFromWhy(text) {
  const match = text.match(/\b(van|car|truck|golf cart)\b/i);
  if (!match) {
    return undefined;
  }
  const value = match[1];
  if (/^golf cart$/i.test(value)) {
    return "Golf Cart";
  }
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function parseWhyWindow(text, now) {
  if (!/tomorrow\s+from\s+8\s*am\s+to\s+noon/i.test(text)) {
    return null;
  }
  return tomorrowMorningWindow(now);
}

function formatExplainBlock(result) {
  if (!result || typeof result !== "object") {
    return "Nothing is blocking that window.";
  }
  if (result.reason === "none") {
    return "Nothing is blocking that window.";
  }
  if (result.reason === "status" && result.status) {
    const label = String(result.status).replace(/_/g, " ");
    if (result.vehicleName) {
      return `${result.vehicleName} is ${label}.`;
    }
    return `A vehicle is ${label}.`;
  }
  if (result.reason === "overlap" && result.reservation && typeof result.reservation === "object") {
    const reservation = result.reservation;
    const start = formatChicagoStart(reservation.start);
    return `Reservation ${reservation.id} is ${reservation.status} to ${reservation.destinationName}, starting ${start}.`;
  }
  return "Nothing is blocking that window.";
}

async function handleWhyBlocked(user, text, now) {
  if (!/\bwhy\b/i.test(text)) {
    return null;
  }
  const window = parseWhyWindow(text, now);
  if (!window) {
    return null;
  }
  const category = parseCategoryFromWhy(text);
  const availArgs = { ...window };
  if (category) {
    availArgs.category = category;
  }
  const availability = await runAllowedTool(user, "check_vehicle_availability", availArgs);
  if (!availability.allowed) {
    return null;
  }
  if (availability.error) {
    return availability.error;
  }
  const free = Array.isArray(availability.data) ? availability.data : [];
  if (free.length > 0) {
    const subject = category ? `One ${category}` : "One vehicle";
    return `${formatAvailability(free)}\n\nThose can be booked. ${subject} in repair or out of service does not block the others.`;
  }

  const tool = findTool("explain_vehicle_block");
  if (!tool || !isToolAllowed(tool, user)) {
    return null;
  }
  if (!category) {
    return "Nothing is free in that window. Vehicles in repair or out of service cannot be booked, and a pending, approved, or in-progress trip can block the rest.";
  }
  const result = await tool.handler(user, { ...window, category });
  if (result.status !== 200) {
    const message =
      typeof result.body?.message === "string"
        ? result.body.message
        : "The tool failed.";
    return message;
  }
  return formatExplainBlock(result.body);
}

function matchChip(text) {
  const normalized = normalizeChipText(text);
  for (const entry of CHIP_HANDLERS) {
    if (normalized === entry.chip) {
      return entry;
    }
  }
  return null;
}

export async function localReply({ user, messages, now }) {
  const text = latestUserText(messages);
  if (!text.trim()) {
    return null;
  }

  const chip = matchChip(text);
  if (chip) {
    const reply = await chip.run(user, now);
    if (typeof reply === "string") {
      return reply;
    }
    return null;
  }

  const category = parseDriveCategory(text);
  if (category) {
    const reply = await handleCategoryDrivers(user, category, now);
    if (typeof reply === "string") {
      return reply;
    }
  }

  return handleWhyBlocked(user, text, now);
}