<script setup>
import { computed, ref, watch } from "vue";
import {
  addDays,
  buildReassignVehicleChoices,
  driverLabel,
  formatDateTime,
  requestorLabel,
  reservationVehiclesList,
  sortSoonestToLatest,
  toLocalDateKey,
} from "../../config/managementHelpers.js";
import { vehicleStatusColor, vehicleStatusLabel } from "../../config/vehicleDisplay.js";
import {
  approveReservation,
  denyReservation,
  getReservationOptions,
  updateReservationVehicles,
} from "../../services/reservationServices.js";

const props = defineProps({
  reservations: { type: Array, default: () => [] },
  calendarReservations: { type: Array, default: () => [] },
  vehicles: { type: Array, default: () => [] },
  maintenanceVehicles: { type: Array, default: () => [] },
  areas: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isSystemAdmin: { type: Boolean, default: false },
});

const emit = defineEmits(["updated", "notify"]);

const search = ref("");
const areaFilter = ref(null);
const vehicleFilter = ref(null);
const startDateFrom = ref(null);
const startDateTo = ref(null);

const busyId = ref(null);

const denyDialogOpen = ref(false);
const denyTarget = ref(null);
const denialReason = ref("");
const denialReasonError = ref("");
const denying = ref(false);

const reassignDialogOpen = ref(false);
const reassignTarget = ref(null);
const reassignVehicleIds = ref([]);
const reassignAllowedIds = ref(null);
const reassignError = ref("");
const reassigning = ref(false);
let reassignFetchToken = 0;

const detailDialogOpen = ref(false);
const detailTargetId = ref(null);

const detailTarget = computed(
  () => props.reservations.find((r) => r.id === detailTargetId.value) ?? null
);

watch(detailTarget, (val) => {
  if (!val && detailDialogOpen.value) {
    detailDialogOpen.value = false;
    detailTargetId.value = null;
  }
});

const areaOptions = computed(() => {
  const names = new Set(props.areas.map((a) => a.name).filter(Boolean));
  for (const r of props.reservations) {
    if (r.areaName) names.add(r.areaName);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
});

const vehicleHealthMap = computed(() => {
  const map = new Map();
  for (const v of props.vehicles) {
    map.set(Number(v.id), {
      status: v.status || "available",
      needsServicing: v.status === "in_repair" || v.status === "out_of_service",
      openServiceRequestCount: 0,
    });
  }
  for (const v of props.maintenanceVehicles) {
    map.set(Number(v.id), {
      status: v.status || "available",
      needsServicing: Boolean(v.needsServicing),
      openServiceRequestCount: Number(v.openServiceRequestCount || 0),
    });
  }
  return map;
});

const vehiclesById = computed(() => {
  const map = new Map();
  for (const v of props.vehicles) {
    map.set(Number(v.id), v);
  }
  return map;
});

function vehicleHealth(vehicleId) {
  return vehicleHealthMap.value.get(Number(vehicleId)) ?? null;
}

function vehicleChipColor(vehicleId) {
  const health = vehicleHealth(vehicleId);
  if (!health) return "primary";
  if (health.status === "in_repair" || health.status === "out_of_service") {
    return vehicleStatusColor(health.status);
  }
  if (health.openServiceRequestCount > 0) {
    return "warning";
  }
  return "primary";
}

function vehicleChipSuffix(vehicleId) {
  const health = vehicleHealth(vehicleId);
  if (!health) return "";
  if (health.status === "in_repair" || health.status === "out_of_service") {
    return ` · ${vehicleStatusLabel(health.status)}`;
  }
  return "";
}

function reservationHealthNotice(reservation) {
  const assigned = assignedVehicles(reservation);
  const issues = [];
  for (const v of assigned) {
    const health = vehicleHealth(v.id);
    if (!health) continue;
    if (health.status === "out_of_service" || health.status === "in_repair") {
      issues.push(`${v.name} is ${vehicleStatusLabel(health.status)}`);
    } else if (health.openServiceRequestCount > 0) {
      issues.push(
        `${v.name} has ${health.openServiceRequestCount} open service ${health.openServiceRequestCount === 1 ? "request" : "requests"}`
      );
    }
  }
  return issues.join("; ");
}

function urgencyBadge(reservation) {
  if (!reservation?.start) return null;
  const startMs = new Date(reservation.start).getTime();
  if (Number.isNaN(startMs)) return null;
  if (startMs < Date.now()) {
    return { label: "Past start", color: "error" };
  }
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const tomorrowKey = toLocalDateKey(addDays(now, 1));
  const startKey = toLocalDateKey(reservation.start);
  if (startKey === todayKey) {
    return { label: "Today", color: "warning" };
  }
  if (startKey === tomorrowKey) {
    return { label: "Tomorrow", color: "warning" };
  }
  return null;
}

const vehicleChoices = computed(() =>
  props.vehicles.map((v) => ({
    id: v.id,
    title: `${v.year ? `${v.year} ` : ""}${v.make} ${v.model}${v.areaAssigned ? ` · ${v.areaAssigned}` : ""}`.trim(),
  }))
);

const reassignVehicleChoices = computed(() => {
  const target = reassignTarget.value;
  const conflictSource =
    props.calendarReservations.length > 0 ? props.calendarReservations : props.reservations;
  return buildReassignVehicleChoices({
    vehicles: props.vehicles,
    statusLookup: (id) => vehicleHealth(id)?.status,
    reservations: conflictSource,
    targetReservation: target,
    allowedIds: reassignAllowedIds.value,
  });
});

function assignedVehicles(reservation) {
  return reservationVehiclesList(reservation);
}

function formatDuration(start, end) {
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return "";
  const totalMinutes = Math.round((endMs - startMs) / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hr" : "hrs"}`);
  if (minutes > 0 && days === 0) parts.push(`${minutes} min`);
  return parts.join(" ");
}

function assignedCapacityInfo(reservation) {
  const assigned = assignedVehicles(reservation);
  if (assigned.length === 0) return null;
  let totalSeats = 0;
  for (const v of assigned) {
    const catalogVehicle = vehiclesById.value.get(Number(v.id));
    const seats = Number(catalogVehicle?.passengerCapacity);
    if (!Number.isInteger(seats) || seats < 1) {
      return null;
    }
    totalSeats += seats;
  }
  return {
    seats: totalSeats,
    overCapacity: Number(reservation.passengers) > totalSeats,
  };
}

function vehicleSeatSuffix(vehicleId) {
  const catalogVehicle = vehiclesById.value.get(Number(vehicleId));
  const seats = Number(catalogVehicle?.passengerCapacity);
  if (!Number.isInteger(seats) || seats < 1) return "";
  return ` (${seats} ${seats === 1 ? "seat" : "seats"})`;
}

function openDetailsDialog(reservation) {
  if (!reservation) return;
  detailTargetId.value = reservation.id;
  detailDialogOpen.value = true;
}

const hasActiveFilters = computed(() =>
  Boolean(
    search.value.trim() ||
      areaFilter.value ||
      vehicleFilter.value ||
      startDateFrom.value ||
      startDateTo.value
  )
);

function clearFilters() {
  search.value = "";
  areaFilter.value = null;
  vehicleFilter.value = null;
  startDateFrom.value = null;
  startDateTo.value = null;
}

const filteredReservations = computed(() => {
  const q = search.value.trim().toLowerCase();
  const fromKey = toLocalDateKey(startDateFrom.value);
  const toKey = toLocalDateKey(startDateTo.value);

  const filtered = props.reservations.filter((r) => {
    if (props.isSystemAdmin && areaFilter.value && r.areaName !== areaFilter.value) {
      return false;
    }

    const assigned = reservationVehiclesList(r);
    const assignedIds = assigned.map((v) => Number(v.id));

    if (vehicleFilter.value && !assignedIds.includes(Number(vehicleFilter.value))) {
      return false;
    }

    if (fromKey || toKey) {
      const startKey = toLocalDateKey(r.start);
      if (fromKey && startKey < fromKey) {
        return false;
      }
      if (toKey && startKey > toKey) {
        return false;
      }
    }

    if (q) {
      const haystack = [
        r.destinationName,
        r.vehicleName,
        ...assigned.map((v) => v.name),
        r.driverName,
        driverLabel(r),
        r.areaName,
        r.purpose,
        r.notes,
        requestorLabel(r),
        r.requestor?.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }

    return true;
  });

  return sortSoonestToLatest(filtered);
});

async function handleApprove(reservation) {
  busyId.value = reservation.id;
  try {
    await approveReservation(reservation.id);
    if (detailTargetId.value === reservation.id) {
      detailDialogOpen.value = false;
      detailTargetId.value = null;
    }
    emit("notify", { text: `Reservation #${reservation.id} approved.`, color: "success" });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to approve reservation.",
      color: "error",
    });
  } finally {
    busyId.value = null;
  }
}

function openDenyDialog(reservation) {
  denyTarget.value = reservation;
  denialReason.value = "";
  denialReasonError.value = "";
  denyDialogOpen.value = true;
}

async function confirmDeny() {
  if (!denialReason.value.trim()) {
    denialReasonError.value = "A denial reason is required.";
    return;
  }
  if (!denyTarget.value) return;

  denying.value = true;
  try {
    await denyReservation(denyTarget.value.id, { reason: denialReason.value.trim() });
    denyDialogOpen.value = false;
    if (detailTargetId.value === denyTarget.value.id) {
      detailDialogOpen.value = false;
      detailTargetId.value = null;
    }
    emit("notify", { text: `Reservation #${denyTarget.value.id} denied.`, color: "success" });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to deny reservation.",
      color: "error",
    });
  } finally {
    denying.value = false;
  }
}

async function openReassignDialog(reservation) {
  const token = ++reassignFetchToken;
  reassignTarget.value = reservation;
  reassignAllowedIds.value = null;
  const availableIds = new Set(reassignVehicleChoices.value.map((v) => Number(v.id)));
  reassignVehicleIds.value = reservationVehiclesList(reservation)
    .map((v) => v.id)
    .filter((id) => availableIds.has(Number(id)));
  reassignError.value = "";
  reassignDialogOpen.value = true;

  try {
    const res = await getReservationOptions({
      start: reservation.start,
      end: reservation.end,
      excludeReservationId: reservation.id,
    });
    if (token !== reassignFetchToken || reassignTarget.value?.id !== reservation.id) {
      return;
    }
    const list = res?.data?.vehicles;
    if (Array.isArray(list)) {
      reassignAllowedIds.value = new Set(list.map((v) => Number(v.id)));
      const nextAvailable = new Set(reassignVehicleChoices.value.map((v) => Number(v.id)));
      reassignVehicleIds.value = reassignVehicleIds.value.filter((id) =>
        nextAvailable.has(Number(id))
      );
    }
  } catch {
    // keep client-side filtering if options lookup fails
  }
}

async function confirmReassign() {
  if (reassignVehicleIds.value.length === 0) {
    reassignError.value = "Select at least one vehicle.";
    return;
  }
  if (!reassignTarget.value) return;

  reassigning.value = true;
  reassignError.value = "";
  try {
    await updateReservationVehicles(reassignTarget.value.id, {
      vehicleIds: reassignVehicleIds.value,
    });
    reassignDialogOpen.value = false;
    emit("notify", {
      text: `Vehicles updated for Reservation #${reassignTarget.value.id}.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    reassignError.value = err?.response?.data?.message || "Failed to update vehicles.";
  } finally {
    reassigning.value = false;
  }
}
</script>

<template>
  <div>
    <v-card variant="outlined" class="pa-4 mb-6">
      <v-row density="comfortable" align="center">
        <v-col cols="12" :md="isSystemAdmin ? 4 : 5">
          <v-text-field
            v-model="search"
            density="compact"
            variant="outlined"
            placeholder="Search destination, vehicle, requestor, driver..."
            prepend-inner-icon="mdi-magnify"
            hide-details
            clearable
          />
        </v-col>
        <v-col v-if="isSystemAdmin" cols="12" sm="4" md="2">
          <v-select
            v-model="areaFilter"
            :items="areaOptions"
            label="Area"
            density="compact"
            variant="outlined"
            hide-details
            clearable
          />
        </v-col>
        <v-col cols="12" :sm="isSystemAdmin ? 4 : 6" :md="isSystemAdmin ? 2 : 3">
          <v-select
            v-model="vehicleFilter"
            :items="vehicleChoices"
            item-title="title"
            item-value="id"
            label="Vehicle"
            density="compact"
            variant="outlined"
            hide-details
            clearable
          />
        </v-col>
        <v-col cols="12" sm="6" md="2">
          <v-date-input
            v-model="startDateFrom"
            label="From"
            prepend-icon=""
            prepend-inner-icon="mdi-calendar"
            density="compact"
            variant="outlined"
            hide-details
            clearable
          />
        </v-col>
        <v-col cols="12" sm="6" md="2">
          <v-date-input
            v-model="startDateTo"
            label="To"
            :min="startDateFrom || undefined"
            prepend-icon=""
            prepend-inner-icon="mdi-calendar"
            density="compact"
            variant="outlined"
            hide-details
            clearable
          />
        </v-col>
      </v-row>
      <div class="d-flex align-center justify-space-between mt-3 flex-wrap ga-2">
        <span class="text-body-2 text-medium-emphasis">
          Showing {{ filteredReservations.length }} pending
          {{ filteredReservations.length === 1 ? "reservation" : "reservations" }} (soonest to
          latest)
        </span>
        <v-btn
          v-if="hasActiveFilters"
          variant="text"
          color="primary"
          size="small"
          class="oc-cta"
          @click="clearFilters"
        >
          Clear filters
        </v-btn>
      </div>
    </v-card>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />

    <v-card v-if="!loading && filteredReservations.length === 0" variant="outlined" class="pa-8 text-center">
      <div class="text-body-1 text-medium-emphasis">
        {{
          reservations.length === 0
            ? "No pending reservations require approval."
            : "No pending reservations match your filters."
        }}
      </div>
    </v-card>

    <div v-else>
      <v-card
        v-for="reservation in filteredReservations"
        :key="reservation.id"
        variant="outlined"
        role="button"
        tabindex="0"
        class="pending-reservation-card pa-5 mb-4"
        @click="openDetailsDialog(reservation)"
        @keydown.enter.prevent="openDetailsDialog(reservation)"
        @keydown.space.prevent="openDetailsDialog(reservation)"
      >
        <div class="d-flex align-start justify-space-between flex-wrap ga-3">
          <div>
            <div class="d-flex align-center flex-wrap ga-2 mb-1">
              <span class="text-h6 font-weight-bold text-primary">
                #{{ reservation.id }} · {{ reservation.destinationName }}
              </span>
              <v-chip size="small" color="warning" variant="tonal" class="font-weight-medium">
                Pending
              </v-chip>
              <v-chip
                v-if="reservation.areaName"
                size="small"
                color="primary"
                variant="tonal"
              >
                {{ reservation.areaName }}
              </v-chip>
            </div>

            <div class="text-body-2 font-weight-medium text-medium-emphasis d-flex align-center flex-wrap ga-2">
              <span class="d-inline-flex align-center ga-1">
                <v-icon icon="mdi-calendar-clock" size="16" />
                <span>{{ formatDateTime(reservation.start) }} — {{ formatDateTime(reservation.end) }}</span>
              </span>
              <v-chip
                v-if="urgencyBadge(reservation)"
                size="x-small"
                :color="urgencyBadge(reservation).color"
                variant="tonal"
              >
                {{ urgencyBadge(reservation).label }}
              </v-chip>
            </div>
          </div>

          <div class="d-flex align-center flex-wrap ga-3">
            <v-btn
              color="success"
              variant="flat"
              size="small"
              class="oc-cta"
              prepend-icon="mdi-check"
              :loading="busyId === reservation.id"
              @click.stop="handleApprove(reservation)"
              @keydown.enter.stop
              @keydown.space.stop
            >
              Approve
            </v-btn>
            <v-btn
              color="error"
              variant="flat"
              size="small"
              class="oc-cta"
              prepend-icon="mdi-close"
              :disabled="busyId === reservation.id"
              @click.stop="openDenyDialog(reservation)"
              @keydown.enter.stop
              @keydown.space.stop
            >
              Deny
            </v-btn>
            <v-btn
              color="primary"
              variant="outlined"
              size="small"
              class="oc-cta"
              prepend-icon="mdi-car-cog"
              :disabled="busyId === reservation.id"
              @click.stop="openReassignDialog(reservation)"
              @keydown.enter.stop
              @keydown.space.stop
            >
              Reassign Vehicles
            </v-btn>
          </div>
        </div>

        <v-divider class="my-3" />

        <v-row density="comfortable" align="start">
          <v-col cols="12" md="5">
            <div class="text-caption text-medium-emphasis mb-1">
              {{ assignedVehicles(reservation).length === 1 ? "Vehicle" : `Vehicles (${assignedVehicles(reservation).length})` }}
            </div>
            <div v-if="assignedVehicles(reservation).length > 0" class="d-flex flex-wrap ga-2">
              <v-chip
                v-for="vehicle in assignedVehicles(reservation)"
                :key="vehicle.id ?? vehicle.name"
                size="small"
                variant="outlined"
                :color="vehicleChipColor(vehicle.id)"
                prepend-icon="mdi-car"
              >
                {{ vehicle.name }}{{ vehicleChipSuffix(vehicle.id) }}
              </v-chip>
            </div>
            <div v-else class="text-body-2 font-weight-medium">
              {{ reservation.vehicleName || "Unassigned" }}
            </div>
            <div
              v-if="reservationHealthNotice(reservation)"
              class="text-caption text-warning font-weight-medium mt-1 d-flex align-center ga-1"
            >
              <v-icon icon="mdi-alert-outline" size="14" />
              <span>{{ reservationHealthNotice(reservation) }} — consider reassigning before approving.</span>
            </div>
          </v-col>

          <v-col cols="12" md="7">
            <v-row density="comfortable">
              <v-col cols="6" sm="4">
                <div class="text-caption text-medium-emphasis">Requestor</div>
                <div class="text-body-2 font-weight-medium">{{ requestorLabel(reservation) }}</div>
              </v-col>
              <v-col cols="6" sm="4">
                <div class="text-caption text-medium-emphasis">Driver</div>
                <div class="text-body-2 font-weight-medium">{{ driverLabel(reservation) }}</div>
              </v-col>
              <v-col cols="6" sm="4">
                <div class="text-caption text-medium-emphasis">Passengers</div>
                <div class="text-body-2 font-weight-medium">{{ reservation.passengers }}</div>
              </v-col>
            </v-row>
          </v-col>
        </v-row>

        <div class="pending-reservation-card__footer d-flex align-center justify-space-between flex-wrap ga-2 mt-3 pt-3">
          <div class="d-flex align-center flex-wrap ga-2">
            <v-chip
              v-if="reservation.purpose"
              size="x-small"
              color="secondary"
              variant="tonal"
              prepend-icon="mdi-clipboard-text-outline"
            >
              Reason included
            </v-chip>
            <v-chip
              v-if="reservation.notes"
              size="x-small"
              color="secondary"
              variant="tonal"
              prepend-icon="mdi-note-text-outline"
            >
              Notes included
            </v-chip>
          </div>
          <span class="text-caption text-primary font-weight-medium d-inline-flex align-center ga-1 ml-auto">
            <span>View full details</span>
            <v-icon icon="mdi-chevron-right" size="16" />
          </span>
        </div>
      </v-card>
    </div>

    <v-dialog v-model="detailDialogOpen" max-width="640">
      <v-card v-if="detailTarget">
        <v-card-title class="d-flex align-start justify-space-between ga-3 pa-5 pb-3">
          <div>
            <div class="d-flex align-center flex-wrap ga-2 mb-1">
              <span class="text-h6 font-weight-bold text-primary">
                #{{ detailTarget.id }} · {{ detailTarget.destinationName }}
              </span>
              <v-chip size="small" color="warning" variant="tonal" class="font-weight-medium">
                Pending
              </v-chip>
              <v-chip
                v-if="detailTarget.areaName"
                size="small"
                color="primary"
                variant="tonal"
              >
                {{ detailTarget.areaName }}
              </v-chip>
              <v-chip
                v-if="urgencyBadge(detailTarget)"
                size="x-small"
                :color="urgencyBadge(detailTarget).color"
                variant="tonal"
              >
                {{ urgencyBadge(detailTarget).label }}
              </v-chip>
            </div>
            <div v-if="detailTarget.createdAt" class="text-caption text-medium-emphasis">
              Submitted {{ formatDateTime(detailTarget.createdAt) }}
            </div>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            aria-label="Close reservation details"
            @click="detailDialogOpen = false"
          />
        </v-card-title>

        <v-divider />

        <v-card-text class="pa-5">
          <v-alert
            v-if="reservationHealthNotice(detailTarget)"
            type="warning"
            variant="tonal"
            density="compact"
            icon="mdi-alert-outline"
            class="mb-4"
          >
            {{ reservationHealthNotice(detailTarget) }} — consider reassigning before approving.
          </v-alert>

          <div class="detail-summary-box rounded-lg pa-4 mb-4">
            <v-row density="comfortable">
              <v-col cols="12">
                <div class="text-caption text-medium-emphasis d-flex align-center ga-1 mb-1">
                  <v-icon icon="mdi-calendar-clock" size="14" />
                  <span>Schedule</span>
                </div>
                <div class="text-body-2 font-weight-medium d-flex align-center flex-wrap ga-2">
                  <span>
                    {{ formatDateTime(detailTarget.start) }} — {{ formatDateTime(detailTarget.end) }}
                  </span>
                  <v-chip
                    v-if="formatDuration(detailTarget.start, detailTarget.end)"
                    size="x-small"
                    color="secondary"
                    variant="tonal"
                  >
                    {{ formatDuration(detailTarget.start, detailTarget.end) }}
                  </v-chip>
                </div>
              </v-col>

              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis d-flex align-center ga-1 mb-1">
                  <v-icon icon="mdi-account-outline" size="14" />
                  <span>Requestor</span>
                </div>
                <div class="text-body-2 font-weight-medium">{{ requestorLabel(detailTarget) }}</div>
                <div
                  v-if="detailTarget.requestor?.email"
                  class="text-caption text-medium-emphasis"
                >
                  {{ detailTarget.requestor.email }}
                </div>
              </v-col>

              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis d-flex align-center ga-1 mb-1">
                  <v-icon icon="mdi-steering" size="14" />
                  <span>Driver</span>
                </div>
                <div class="text-body-2 font-weight-medium">{{ driverLabel(detailTarget) }}</div>
                <div v-if="detailTarget.driverEmail" class="text-caption text-medium-emphasis">
                  {{ detailTarget.driverEmail }}
                </div>
              </v-col>

              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis d-flex align-center ga-1 mb-1">
                  <v-icon icon="mdi-account-group-outline" size="14" />
                  <span>Passengers</span>
                </div>
                <div class="text-body-2 font-weight-medium">
                  {{ detailTarget.passengers }}
                  {{ detailTarget.passengers === 1 ? "passenger" : "passengers" }}
                </div>
                <div
                  v-if="assignedCapacityInfo(detailTarget)"
                  class="text-caption"
                  :class="
                    assignedCapacityInfo(detailTarget).overCapacity
                      ? 'text-error font-weight-medium'
                      : 'text-medium-emphasis'
                  "
                >
                  {{ assignedCapacityInfo(detailTarget).seats }} total seats assigned
                </div>
              </v-col>

              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis d-flex align-center ga-1 mb-1">
                  <v-icon icon="mdi-car-multiple" size="14" />
                  <span>
                    {{
                      assignedVehicles(detailTarget).length === 1
                        ? "Assigned Vehicle"
                        : `Assigned Vehicles (${assignedVehicles(detailTarget).length})`
                    }}
                  </span>
                </div>
                <div
                  v-if="assignedVehicles(detailTarget).length > 0"
                  class="d-flex flex-wrap ga-2"
                >
                  <v-chip
                    v-for="vehicle in assignedVehicles(detailTarget)"
                    :key="vehicle.id ?? vehicle.name"
                    size="small"
                    variant="outlined"
                    :color="vehicleChipColor(vehicle.id)"
                    prepend-icon="mdi-car"
                  >
                    {{ vehicle.name }}{{ vehicleSeatSuffix(vehicle.id) }}{{ vehicleChipSuffix(vehicle.id) }}
                  </v-chip>
                </div>
                <div v-else class="text-body-2 font-weight-medium">
                  {{ detailTarget.vehicleName || "Unassigned" }}
                </div>
              </v-col>
            </v-row>
          </div>

          <div
            class="detail-text-block pa-3 rounded-lg mb-3"
            :class="{ 'detail-text-block--empty': !detailTarget.purpose }"
          >
            <div class="text-caption font-weight-bold text-medium-emphasis d-flex align-center ga-1 mb-1">
              <v-icon icon="mdi-clipboard-text-outline" size="14" />
              <span>Reason / Purpose</span>
            </div>
            <div v-if="detailTarget.purpose" class="text-body-2 detail-text-block__content">
              {{ detailTarget.purpose }}
            </div>
            <div v-else class="text-body-2 text-medium-emphasis font-italic">
              No reason provided.
            </div>
          </div>

          <div
            class="detail-text-block pa-3 rounded-lg"
            :class="{ 'detail-text-block--empty': !detailTarget.notes }"
          >
            <div class="text-caption font-weight-bold text-medium-emphasis d-flex align-center ga-1 mb-1">
              <v-icon icon="mdi-note-text-outline" size="14" />
              <span>Notes</span>
            </div>
            <div v-if="detailTarget.notes" class="text-body-2 detail-text-block__content">
              {{ detailTarget.notes }}
            </div>
            <div v-else class="text-body-2 text-medium-emphasis font-italic">
              No additional notes.
            </div>
          </div>
        </v-card-text>

        <v-divider />

        <v-card-actions class="px-5 py-4 ga-2 flex-wrap">
          <v-btn
            color="success"
            variant="flat"
            size="small"
            class="oc-cta"
            prepend-icon="mdi-check"
            :loading="busyId === detailTarget.id"
            @click="handleApprove(detailTarget)"
          >
            Approve
          </v-btn>
          <v-btn
            color="error"
            variant="flat"
            size="small"
            class="oc-cta"
            prepend-icon="mdi-close"
            :disabled="busyId === detailTarget.id"
            @click="openDenyDialog(detailTarget)"
          >
            Deny
          </v-btn>
          <v-btn
            color="primary"
            variant="outlined"
            size="small"
            class="oc-cta"
            prepend-icon="mdi-car-cog"
            :disabled="busyId === detailTarget.id"
            @click="openReassignDialog(detailTarget)"
          >
            Reassign Vehicles
          </v-btn>
          <v-spacer />
          <v-btn variant="text" class="oc-cta" @click="detailDialogOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="denyDialogOpen" max-width="480">
      <v-card>
        <v-card-title class="text-h6 font-weight-bold">
          Deny Reservation #{{ denyTarget?.id }}
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">
            Provide a reason for denying this reservation to {{ denyTarget?.destinationName }}.
          </p>
          <v-textarea
            v-model="denialReason"
            label="Denial reason"
            rows="3"
            variant="outlined"
            :error-messages="denialReasonError"
            autofocus
            @update:model-value="denialReasonError = ''"
          />
        </v-card-text>
        <v-card-actions class="px-6 pb-4 ga-2">
          <v-spacer />
          <v-btn variant="text" class="oc-cta" @click="denyDialogOpen = false">Cancel</v-btn>
          <v-btn
            color="error"
            variant="flat"
            class="oc-cta"
            :loading="denying"
            @click="confirmDeny"
          >
            Confirm Deny
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="reassignDialogOpen" max-width="520">
      <v-card>
        <v-card-title class="text-h6 font-weight-bold">
          Reassign Vehicles · Reservation #{{ reassignTarget?.id }}
        </v-card-title>
        <v-card-text>
          <p v-if="reassignTarget" class="text-caption text-medium-emphasis mb-3">
            Needs capacity for {{ reassignTarget.passengers }}
            {{ reassignTarget.passengers === 1 ? "passenger" : "passengers" }}
            <span v-if="reassignTarget.areaName"> · Area: {{ reassignTarget.areaName }}</span>
          </p>
          <v-alert v-if="reassignError" type="error" class="mb-3">{{ reassignError }}</v-alert>
          <v-select
            v-model="reassignVehicleIds"
            :items="reassignVehicleChoices"
            item-title="title"
            item-value="id"
            label="Assigned vehicles"
            no-data-text="No available vehicles for this reservation."
            multiple
            chips
            closable-chips
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions class="px-6 pb-4 ga-2">
          <v-spacer />
          <v-btn variant="text" class="oc-cta" @click="reassignDialogOpen = false">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            class="oc-cta"
            :loading="reassigning"
            @click="confirmReassign"
          >
            Save Vehicles
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.pending-reservation-card {
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}

.pending-reservation-card:hover {
  border-color: rgb(var(--v-theme-primary)) !important;
  background-color: rgba(var(--v-theme-primary), 0.025);
}

.pending-reservation-card:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.pending-reservation-card__footer {
  border-top: 1px solid rgba(var(--v-theme-outline), 0.2);
}

.detail-summary-box {
  background-color: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-outline), 0.25);
}

.detail-text-block {
  background-color: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-outline), 0.25);
  border-left: 3px solid rgb(var(--v-theme-primary));
}

.detail-text-block--empty {
  border-left-color: rgba(var(--v-theme-outline), 0.45);
}

.detail-text-block__content {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}
</style>
