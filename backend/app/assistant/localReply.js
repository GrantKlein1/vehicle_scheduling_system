import { isSystemAdmin } from "../authorization/roles.js";
import { findTool, isToolAllowed } from "./tools.registry.js";

const TIME_ZONE = "America/Chicago";
const TABLE_LIMIT = 8;

const BOOK_FORM_REPLY =
  "Fill in Destination, Vehicle type, and Passengers on the trip form to book a trip.";

const MAINTENANCE_PENDING_REPLY =
  "Booked trips and reservations are not available to maintenance in the assistant.";

const CHIP_HANDLERS = [
  { chip: "what's still pending", run: handlePending },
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
  const head = `| ${headers.join(" | ")} |`;
  const divider = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows
    .slice(0, TABLE_LIMIT)
    .map((row) => `| ${row.map(escapeCell).join(" | ")} |`)
    .join("\n");
  return `${head}\n${divider}\n${body}`;
}

function countSentence(label, count) {
  const noun = count === 1 ? label.replace(/s$/, "") : label;
  return `${count} ${noun}.`;
}

function formatReservations(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const intro = countSentence("pending reservations", list.length);
  if (list.length === 0) {
    return intro;
  }
  const table = markdownTable(
    ["status", "vehicle", "destination", "start"],
    list.map((row) => [
      row.status,
      row.vehicleName,
      row.destinationName,
      formatChicagoStart(row.start),
    ])
  );
  return `${intro}\n\n${table}`;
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

function formatVanDrivers(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const vanDrivers = list.filter((row) => {
    const raw = row.approvedCategories;
    if (!raw) {
      return false;
    }
    const categories =
      typeof raw === "string"
        ? raw.split(",").map((part) => part.trim())
        : Array.isArray(raw)
          ? raw
          : [];
    return categories.includes("Van");
  });
  const intro = countSentence("drivers approved for Van", vanDrivers.length);
  if (vanDrivers.length === 0) {
    return intro;
  }
  const headers = ["name"];
  if (vanDrivers.some((row) => row.status != null && row.status !== "")) {
    headers.push("status");
  }
  const table = markdownTable(
    headers,
    vanDrivers.map((row) => {
      const cells = [row.name];
      if (headers.length > 1) {
        cells.push(row.status ?? "");
      }
      return cells;
    })
  );
  return `${intro}\n\n${table}`;
}

function formatDrivers(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const intro = countSentence("drivers", list.length);
  if (list.length === 0) {
    return intro;
  }
  const headers = ["name"];
  if (list.some((row) => row.status != null && row.status !== "")) {
    headers.push("status");
  }
  const table = markdownTable(
    headers,
    list.map((row) => {
      const cells = [row.name];
      if (headers.length > 1) {
        cells.push(row.status ?? "");
      }
      return cells;
    })
  );
  return `${intro}\n\n${table}`;
}

async function handlePending(user) {
  if (effectiveRole(user) === "maintenance") {
    return MAINTENANCE_PENDING_REPLY;
  }
  const outcome = await runAllowedTool(user, "list_reservations", {
    status: "pending",
    limit: 8,
  });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatReservations(outcome.data);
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
  const outcome = await runAllowedTool(user, "list_vehicles", { status: "in_repair" });
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatVehicles(outcome.data, "in repair");
}

async function handleDrivers(user) {
  const outcome = await runAllowedTool(user, "list_drivers", {});
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatDrivers(outcome.data);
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

async function handleVanDrivers(user) {
  const outcome = await runAllowedTool(user, "list_drivers", {});
  if (!outcome.allowed) {
    return null;
  }
  if (outcome.error) {
    return outcome.error;
  }
  return formatVanDrivers(outcome.data);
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
  const tool = findTool("explain_vehicle_block");
  if (!tool || !isToolAllowed(tool, user)) {
    return null;
  }
  const args = { ...window };
  const category = parseCategoryFromWhy(text);
  if (category) {
    args.category = category;
  }
  const result = await tool.handler(user, args);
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

  return handleWhyBlocked(user, text, now);
}