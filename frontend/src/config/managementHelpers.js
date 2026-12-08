import { vehicleStatusLabel } from "./vehicleDisplay.js";

const RESERVATION_STATUS_LABELS = {
  pending: "Pending",
  approved: "Approved",
  in_progress: "In Progress",
  completed: "Completed",
  denied: "Denied",
  cancelled: "Cancelled",
};

const RESERVATION_STATUS_COLORS = {
  pending: "warning",
  approved: "success",
  in_progress: "primary",
  completed: "secondary",
  denied: "error",
  cancelled: "grey",
};

export function reservationStatusLabel(status) {
  const key = String(status || "").trim().toLowerCase();
  if (!key) return "";
  return RESERVATION_STATUS_LABELS[key] ?? key.replace(/_/g, " ");
}

export function reservationStatusColor(status) {
  const key = String(status || "").trim().toLowerCase();
  return RESERVATION_STATUS_COLORS[key] ?? "primary";
}

export function formatDateTime(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTimeOnly(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

const NAME_SUFFIX_RE = /^(jr\.?|sr\.?|ii|iii|iv|v|phd|md)$/i;

export function formatPersonName(rawName) {
  const trimmed = String(rawName ?? "").trim();
  if (!trimmed) return "";
  const commaIdx = trimmed.indexOf(",");
  if (commaIdx === -1) return trimmed;
  const before = trimmed.slice(0, commaIdx).trim();
  const after = trimmed.slice(commaIdx + 1).trim();
  if (!before || !after || NAME_SUFFIX_RE.test(after)) {
    return trimmed;
  }
  return `${after} ${before}`;
}

export function driverLabel(reservation) {
  if (!reservation) return "Unassigned";
  if (typeof reservation === "string") {
    return formatPersonName(reservation) || "Unassigned";
  }
  if (Array.isArray(reservation.drivers) && reservation.drivers.length > 0) {
    const names = reservation.drivers
      .map((driver) => formatPersonName(driver.name) || driver.name)
      .filter(Boolean);
    if (names.length) return names.join(", ");
  }
  const nested = reservation.driver;
  if (nested && (nested.firstName || nested.lastName)) {
    const full = `${nested.firstName || ""} ${nested.lastName || ""}`.trim();
    if (full) return full;
  }
  return formatPersonName(reservation.driverName) || "Unassigned";
}

export function requestorLabel(item) {
  const req = item?.requestor || item;
  if (!req) return "Unknown";
  const full = `${req.fName || ""} ${req.lName || ""}`.trim();
  return full || req.email || "Unknown";
}

export function reservationVehiclesList(reservation) {
  if (!reservation) return [];
  if (Array.isArray(reservation.vehicles) && reservation.vehicles.length > 0) {
    return reservation.vehicles.map((vehicle) => ({
      id: vehicle.id,
      name: vehicle.name || vehicle.vehicleName || `Vehicle ${vehicle.id}`,
    }));
  }
  if (reservation.vehicleId) {
    return [
      {
        id: reservation.vehicleId,
        name: reservation.vehicleName || `Vehicle ${reservation.vehicleId}`,
      },
    ];
  }
  return [];
}

export function sortSoonestToLatest(list) {
  return [...list].sort((a, b) => {
    const startDiff = new Date(a.start).getTime() - new Date(b.start).getTime();
    if (startDiff !== 0 && !Number.isNaN(startDiff)) {
      return startDiff;
    }
    return Number(a.id) - Number(b.id);
  });
}

export function startOfWeekSunday(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function toLocalDateKey(date) {
  if (!date) return "";
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return date.trim();
  }
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function weekDays(weekStart) {
  const todayKey = toLocalDateKey(new Date());
  return Array.from({ length: 7 }, (_, index) => {
    const dayDate = addDays(weekStart, index);
    const dayStart = new Date(dayDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = addDays(dayStart, 1);
    const dateKey = toLocalDateKey(dayStart);
    return {
      index,
      date: dayStart,
      dateKey,
      isToday: dateKey === todayKey,
      dayName: dayStart.toLocaleDateString("en-US", { weekday: "short" }),
      dateLabel: dayStart.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      dayStartMs: dayStart.getTime(),
      dayEndMs: dayEnd.getTime(),
    };
  });
}

export function formatWeekRange(weekStart) {
  const weekEnd = addDays(weekStart, 6);
  const startLabel = weekStart.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endLabel = weekEnd.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}

export function reservationOverlapsDay(reservation, dayStartMs, dayEndMs) {
  const startMs = new Date(reservation.start).getTime();
  const endMs = new Date(reservation.end).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return false;
  }
  return startMs < dayEndMs && endMs > dayStartMs;
}

const UNAVAILABLE_VEHICLE_STATUSES = new Set(["in_repair", "out_of_service"]);
const ACTIVE_RESERVATION_STATUSES = new Set(["pending", "approved", "in_progress"]);

export function isVehicleBookableStatus(status) {
  const normalized = String(status || "available").trim().toLowerCase();
  return !UNAVAILABLE_VEHICLE_STATUSES.has(normalized);
}

export function overlappingVehicleIds(reservations, start, end, excludeReservationId = null) {
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  const blocked = new Set();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return blocked;
  }
  for (const r of reservations || []) {
    if (excludeReservationId != null && Number(r.id) === Number(excludeReservationId)) {
      continue;
    }
    const status = String(r.status || "").trim().toLowerCase();
    if (!ACTIVE_RESERVATION_STATUSES.has(status)) {
      continue;
    }
    const rStart = new Date(r.start).getTime();
    const rEnd = new Date(r.end).getTime();
    if (Number.isNaN(rStart) || Number.isNaN(rEnd)) {
      continue;
    }
    if (rStart < endMs && rEnd > startMs) {
      for (const v of reservationVehiclesList(r)) {
        if (v.id != null) {
          blocked.add(Number(v.id));
        }
      }
    }
  }
  return blocked;
}

export function filterAvailableVehicles(
  vehicles,
  {
    statusLookup = null,
    reservations = null,
    start = null,
    end = null,
    excludeReservationId = null,
    allowedIds = null,
  } = {}
) {
  const blocked =
    start && end && Array.isArray(reservations)
      ? overlappingVehicleIds(reservations, start, end, excludeReservationId)
      : new Set();

  return (vehicles || []).filter((vehicle) => {
    const id = Number(vehicle.id);
    if (allowedIds && !allowedIds.has(id)) {
      return false;
    }
    const effectiveStatus =
      (typeof statusLookup === "function" ? statusLookup(id) : null) || vehicle.status;
    if (!isVehicleBookableStatus(effectiveStatus)) {
      return false;
    }
    if (blocked.has(id)) {
      return false;
    }
    return true;
  });
}

export function buildReassignVehicleChoices({
  vehicles,
  statusLookup = null,
  reservations = null,
  targetReservation = null,
  allowedIds = null,
} = {}) {
  const targetArea = targetReservation?.areaName || "";
  const resolveStatus = (vehicle) =>
    (typeof statusLookup === "function" ? statusLookup(Number(vehicle.id)) : null) ||
    vehicle.status ||
    "available";

  return filterAvailableVehicles(vehicles, {
    statusLookup,
    reservations,
    start: targetReservation?.start,
    end: targetReservation?.end,
    excludeReservationId: targetReservation?.id,
    allowedIds,
  })
    .sort((a, b) => {
      const aAvail = resolveStatus(a) === "available" ? 0 : 1;
      const bAvail = resolveStatus(b) === "available" ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      if (targetArea) {
        const aArea = a.areaAssigned === targetArea ? 0 : 1;
        const bArea = b.areaAssigned === targetArea ? 0 : 1;
        if (aArea !== bArea) return aArea - bArea;
      }
      return `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`);
    })
    .map((v) => {
      const status = resolveStatus(v);
      const seats = v.passengerCapacity ? `${v.passengerCapacity} seats` : "";
      const parts = [
        `${v.year ? `${v.year} ` : ""}${v.make} ${v.model}`.trim(),
        v.areaAssigned,
        seats,
        vehicleStatusLabel(status),
      ].filter(Boolean);
      return { id: v.id, title: parts.join(" · ") };
    });
}
