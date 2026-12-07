<script setup>
import { computed, ref } from "vue";
import {
  addDays,
  buildReassignVehicleChoices,
  driverLabel,
  formatDateTime,
  formatTimeOnly,
  formatWeekRange,
  requestorLabel,
  reservationOverlapsDay,
  reservationStatusColor,
  reservationStatusLabel,
  reservationVehiclesList,
  sortSoonestToLatest,
  startOfWeekSunday,
  toLocalDateKey,
  weekDays,
} from "../../config/managementHelpers.js";
import {
  approveReservation,
  denyReservation,
  getReservationOptions,
  updateReservationVehicles,
} from "../../services/reservationServices.js";

const props = defineProps({
  reservations: { type: Array, default: () => [] },
  vehicles: { type: Array, default: () => [] },
  maintenanceVehicles: { type: Array, default: () => [] },
  areas: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isSystemAdmin: { type: Boolean, default: false },
});

const emit = defineEmits(["updated", "notify"]);

const weekStart = ref(startOfWeekSunday(new Date()));
const statusFilter = ref("all");
const areaFilter = ref(null);
const search = ref("");

const detailDialogOpen = ref(false);
const selectedReservation = ref(null);
const actionBusy = ref(false);
const denyMode = ref(false);
const denialReason = ref("");
const denialReasonError = ref("");
const reassignMode = ref(false);
const reassignVehicleIds = ref([]);
const reassignAllowedIds = ref(null);
const reassignError = ref("");
let reassignFetchToken = 0;

const vehicleStatusMap = computed(() => {
  const map = new Map();
  for (const v of props.vehicles) {
    map.set(Number(v.id), v.status || "available");
  }
  for (const v of props.maintenanceVehicles) {
    map.set(Number(v.id), v.status || "available");
  }
  return map;
});

const days = computed(() => weekDays(weekStart.value));
const weekLabel = computed(() => formatWeekRange(weekStart.value));
const isCurrentWeek = computed(
  () => toLocalDateKey(weekStart.value) === toLocalDateKey(startOfWeekSunday(new Date()))
);

const areaOptions = computed(() => {
  const names = new Set(props.areas.map((a) => a.name).filter(Boolean));
  for (const r of props.reservations) {
    if (r.areaName) names.add(r.areaName);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
});

const showAreaOnCard = computed(() => props.isSystemAdmin && !areaFilter.value);

const ACTIVE_CALENDAR_STATUSES = new Set(["pending", "approved", "in_progress", "completed"]);

const baseFilteredReservations = computed(() => {
  const q = search.value.trim().toLowerCase();
  return sortSoonestToLatest(
    props.reservations.filter((r) => {
      const status = String(r.status || "").toLowerCase();
      if (!ACTIVE_CALENDAR_STATUSES.has(status)) {
        return false;
      }
      if (props.isSystemAdmin && areaFilter.value && r.areaName !== areaFilter.value) {
        return false;
      }
      if (q) {
        const haystack = [
          r.vehicleName,
          r.destinationName,
          r.driverName,
          driverLabel(r),
          r.areaName,
          requestorLabel(r),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    })
  );
});

const weekBaseReservations = computed(() => {
  const weekStartMs = days.value[0]?.dayStartMs;
  const weekEndMs = days.value[6]?.dayEndMs;
  if (weekStartMs == null || weekEndMs == null) return [];
  return baseFilteredReservations.value.filter((r) =>
    reservationOverlapsDay(r, weekStartMs, weekEndMs)
  );
});

const weekStatusCounts = computed(() => {
  const counts = { all: 0, pending: 0, approved: 0, in_progress: 0, completed: 0 };
  for (const r of weekBaseReservations.value) {
    const status = String(r.status || "").toLowerCase();
    counts.all += 1;
    if (status in counts) {
      counts[status] += 1;
    }
  }
  return counts;
});

const filteredReservations = computed(() => {
  if (statusFilter.value === "all") {
    return baseFilteredReservations.value;
  }
  return baseFilteredReservations.value.filter(
    (r) => String(r.status || "").toLowerCase() === statusFilter.value
  );
});

const hasActiveFilters = computed(() =>
  Boolean(
    statusFilter.value !== "all" ||
      (props.isSystemAdmin && areaFilter.value) ||
      search.value.trim()
  )
);

function clearFilters() {
  statusFilter.value = "all";
  areaFilter.value = null;
  search.value = "";
}

const dayColumns = computed(() =>
  days.value.map((day) => ({
    ...day,
    items: filteredReservations.value.filter((r) =>
      reservationOverlapsDay(r, day.dayStartMs, day.dayEndMs)
    ),
  }))
);

const totalVisibleInWeek = computed(() =>
  dayColumns.value.reduce((sum, day) => sum + day.items.length, 0)
);

function previousWeek() {
  weekStart.value = addDays(weekStart.value, -7);
}

function nextWeek() {
  weekStart.value = addDays(weekStart.value, 7);
}

function goToToday() {
  weekStart.value = startOfWeekSunday(new Date());
}

function eventTimeLabel(reservation, day) {
  const startKey = toLocalDateKey(reservation.start);
  const endKey = toLocalDateKey(reservation.end);
  if (startKey === day.dateKey && endKey === day.dateKey) {
    return `${formatTimeOnly(reservation.start)} – ${formatTimeOnly(reservation.end)}`;
  }
  if (startKey === day.dateKey) {
    return `Starts ${formatTimeOnly(reservation.start)}`;
  }
  if (endKey === day.dateKey) {
    return `Ends ${formatTimeOnly(reservation.end)}`;
  }
  return "All day";
}

function openDetails(reservation) {
  selectedReservation.value = reservation;
  denyMode.value = false;
  denialReason.value = "";
  denialReasonError.value = "";
  reassignMode.value = false;
  reassignVehicleIds.value = reservationVehiclesList(reservation).map((v) => v.id);
  reassignError.value = "";
  detailDialogOpen.value = true;
}

const reassignVehicleChoices = computed(() =>
  buildReassignVehicleChoices({
    vehicles: props.vehicles,
    statusLookup: (id) => vehicleStatusMap.value.get(id),
    reservations: props.reservations,
    targetReservation: selectedReservation.value,
    allowedIds: reassignAllowedIds.value,
  })
);

async function enterReassignMode() {
  if (!selectedReservation.value) return;
  const target = selectedReservation.value;
  const token = ++reassignFetchToken;
  denyMode.value = false;
  reassignAllowedIds.value = null;
  const availableIds = new Set(reassignVehicleChoices.value.map((v) => Number(v.id)));
  reassignVehicleIds.value = reservationVehiclesList(target)
    .map((v) => v.id)
    .filter((id) => availableIds.has(Number(id)));
  reassignError.value = "";
  reassignMode.value = true;

  try {
    const res = await getReservationOptions({
      start: target.start,
      end: target.end,
      excludeReservationId: target.id,
    });
    if (token !== reassignFetchToken || selectedReservation.value?.id !== target.id) {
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

async function handleQuickReassign() {
  if (!selectedReservation.value) return;
  if (reassignVehicleIds.value.length === 0) {
    reassignError.value = "Select at least one vehicle.";
    return;
  }
  actionBusy.value = true;
  reassignError.value = "";
  try {
    await updateReservationVehicles(selectedReservation.value.id, {
      vehicleIds: reassignVehicleIds.value,
    });
    detailDialogOpen.value = false;
    emit("notify", {
      text: `Vehicles updated for Reservation #${selectedReservation.value.id}.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    reassignError.value = err?.response?.data?.message || "Failed to update vehicles.";
  } finally {
    actionBusy.value = false;
  }
}

async function handleQuickApprove() {
  if (!selectedReservation.value) return;
  const reservationId = selectedReservation.value.id;
  actionBusy.value = true;
  try {
    await approveReservation(reservationId);
    detailDialogOpen.value = false;
    emit("notify", {
      text: `Reservation #${reservationId} approved.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to approve reservation.",
      color: "error",
    });
  } finally {
    actionBusy.value = false;
  }
}

async function handleQuickDeny() {
  if (!denialReason.value.trim()) {
    denialReasonError.value = "A denial reason is required.";
    return;
  }
  if (!selectedReservation.value) return;
  actionBusy.value = true;
  try {
    await denyReservation(selectedReservation.value.id, {
      reason: denialReason.value.trim(),
    });
    detailDialogOpen.value = false;
    emit("notify", {
      text: `Reservation #${selectedReservation.value.id} denied.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to deny reservation.",
      color: "error",
    });
  } finally {
    actionBusy.value = false;
  }
}
</script>

<template>
  <div>
    <v-card variant="outlined" class="pa-4 mb-6">
      <div class="d-flex align-center justify-space-between flex-wrap ga-3 mb-3">
        <div class="d-flex align-center ga-3">
          <v-btn
            icon="mdi-chevron-left"
            variant="outlined"
            color="primary"
            size="small"
            aria-label="Previous week"
            @click="previousWeek"
          />
          <v-btn
            :variant="isCurrentWeek ? 'tonal' : 'outlined'"
            color="primary"
            size="small"
            class="oc-cta"
            :disabled="isCurrentWeek"
            @click="goToToday"
          >
            Today
          </v-btn>
          <v-btn
            icon="mdi-chevron-right"
            variant="outlined"
            color="primary"
            size="small"
            aria-label="Next week"
            @click="nextWeek"
          />
          <h2 class="text-h6 font-weight-bold ml-1">{{ weekLabel }}</h2>
        </div>

        <v-chip-group
          v-model="statusFilter"
          mandatory
          selected-class="text-primary font-weight-bold"
        >
          <v-chip value="all" filter variant="tonal">All ({{ weekStatusCounts.all }})</v-chip>
          <v-chip value="pending" filter variant="tonal">Pending ({{ weekStatusCounts.pending }})</v-chip>
          <v-chip value="approved" filter variant="tonal">Approved ({{ weekStatusCounts.approved }})</v-chip>
          <v-chip value="in_progress" filter variant="tonal">
            In Progress ({{ weekStatusCounts.in_progress }})
          </v-chip>
          <v-chip value="completed" filter variant="tonal">
            Completed ({{ weekStatusCounts.completed }})
          </v-chip>
        </v-chip-group>
      </div>

      <v-row density="comfortable" align="center">
        <v-col cols="12" :md="isSystemAdmin ? 8 : 12">
          <v-text-field
            v-model="search"
            density="compact"
            variant="outlined"
            placeholder="Filter calendar by vehicle, destination, driver, or requestor..."
            prepend-inner-icon="mdi-magnify"
            hide-details
            clearable
          />
        </v-col>
        <v-col v-if="isSystemAdmin" cols="12" md="4">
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
      </v-row>
    </v-card>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />

    <v-alert
      v-if="!loading && hasActiveFilters && totalVisibleInWeek === 0"
      type="info"
      variant="tonal"
      class="mb-4"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-2">
        <span>No trips match your filters for this week.</span>
        <v-btn
          variant="text"
          color="primary"
          size="small"
          class="oc-cta"
          @click="clearFilters"
        >
          Clear filters
        </v-btn>
      </div>
    </v-alert>

    <div class="weekly-grid">
      <v-card
        v-for="day in dayColumns"
        :key="day.dateKey"
        variant="outlined"
        class="weekly-grid__day d-flex flex-column"
        :class="{ 'weekly-grid__day--today': day.isToday }"
      >
        <div
          class="weekly-grid__header px-3 py-2 d-flex align-center justify-space-between"
          :class="{ 'weekly-grid__header--today': day.isToday }"
        >
          <div>
            <div class="text-subtitle-2 font-weight-bold">{{ day.dayName }}</div>
            <div class="text-caption text-medium-emphasis">{{ day.dateLabel }}</div>
          </div>
          <v-chip
            v-if="day.items.length > 0"
            size="x-small"
            :color="day.isToday ? 'primary' : 'secondary'"
            variant="tonal"
          >
            {{ day.items.length }}
          </v-chip>
        </div>

        <v-divider />

        <div class="flex-grow-1 weekly-grid__body">
          <div
            v-if="day.items.length === 0"
            class="text-caption text-medium-emphasis text-center py-6"
          >
            No trips
          </div>

          <div
            v-for="reservation in day.items"
            :key="`${day.dateKey}-${reservation.id}`"
            role="button"
            tabindex="0"
            class="calendar-event rounded-lg"
            :class="`calendar-event--${reservation.status}`"
            :title="`${eventTimeLabel(reservation, day)} — ${reservation.vehicleName} (${reservation.destinationName}) · Driver: ${driverLabel(reservation)} · ${reservation.passengers} pax`"
            @click="openDetails(reservation)"
            @keydown.enter.prevent="openDetails(reservation)"
          >
            <div class="calendar-event__time">
              {{ eventTimeLabel(reservation, day) }}
            </div>
            <div class="calendar-event__vehicle">
              {{ reservation.vehicleName }}
            </div>
            <div class="calendar-event__destination">
              {{ reservation.destinationName }}
            </div>
            <div class="calendar-event__meta">
              <span
                class="calendar-event__status"
                :class="`calendar-event__status--${reservation.status}`"
              >
                <span class="calendar-event__dot" aria-hidden="true" />
                {{ reservationStatusLabel(reservation.status) }}
              </span>
              <span
                v-if="showAreaOnCard && reservation.areaName"
                class="calendar-event__area"
              >
                · {{ reservation.areaName }}
              </span>
            </div>
          </div>
        </div>
      </v-card>
    </div>

    <v-dialog v-model="detailDialogOpen" max-width="560">
      <v-card v-if="selectedReservation">
        <v-card-title class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span class="text-h6 font-weight-bold">
            Reservation #{{ selectedReservation.id }}
          </span>
          <v-chip
            size="small"
            :color="reservationStatusColor(selectedReservation.status)"
            variant="flat"
            class="font-weight-medium"
          >
            {{ reservationStatusLabel(selectedReservation.status) }}
          </v-chip>
        </v-card-title>
        <v-card-text>
          <v-row density="comfortable" class="text-body-2">
            <v-col cols="12">
              <div class="text-caption text-medium-emphasis">Schedule</div>
              <div class="font-weight-medium">
                {{ formatDateTime(selectedReservation.start) }} —
                {{ formatDateTime(selectedReservation.end) }}
              </div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Destination</div>
              <div>{{ selectedReservation.destinationName }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Area</div>
              <div>{{ selectedReservation.areaName || "None" }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Vehicles</div>
              <div>{{ selectedReservation.vehicleName }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Requestor</div>
              <div>{{ requestorLabel(selectedReservation) }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Driver</div>
              <div>{{ driverLabel(selectedReservation) }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Passengers</div>
              <div>{{ selectedReservation.passengers }}</div>
            </v-col>
            <v-col v-if="selectedReservation.purpose" cols="12">
              <div class="text-caption text-medium-emphasis">Purpose</div>
              <div>{{ selectedReservation.purpose }}</div>
            </v-col>
            <v-col v-if="selectedReservation.notes" cols="12">
              <div class="text-caption text-medium-emphasis">Notes</div>
              <div>{{ selectedReservation.notes }}</div>
            </v-col>
          </v-row>

          <div v-if="denyMode" class="mt-4">
            <v-textarea
              v-model="denialReason"
              label="Denial reason"
              rows="2"
              variant="outlined"
              :error-messages="denialReasonError"
              @update:model-value="denialReasonError = ''"
            />
          </div>

          <div v-if="reassignMode" class="mt-4">
            <v-alert v-if="reassignError" type="error" class="mb-2">{{ reassignError }}</v-alert>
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
              density="compact"
            />
          </div>
        </v-card-text>
        <v-card-actions class="px-6 pb-4 ga-2 flex-wrap">
          <template v-if="reassignMode">
            <v-btn variant="text" class="oc-cta" @click="reassignMode = false">Back</v-btn>
            <v-btn
              color="primary"
              variant="flat"
              class="oc-cta"
              :loading="actionBusy"
              @click="handleQuickReassign"
            >
              Save Vehicles
            </v-btn>
          </template>
          <template v-else-if="selectedReservation.status === 'pending'">
            <template v-if="!denyMode">
              <v-btn
                color="success"
                variant="flat"
                class="oc-cta"
                :loading="actionBusy"
                @click="handleQuickApprove"
              >
                Approve
              </v-btn>
              <v-btn
                color="error"
                variant="flat"
                class="oc-cta"
                :disabled="actionBusy"
                @click="denyMode = true"
              >
                Deny
              </v-btn>
              <v-btn
                v-if="vehicles.length > 0"
                color="primary"
                variant="outlined"
                class="oc-cta"
                :disabled="actionBusy"
                @click="enterReassignMode"
              >
                Reassign
              </v-btn>
            </template>
            <template v-else>
              <v-btn variant="text" class="oc-cta" @click="denyMode = false">Back</v-btn>
              <v-btn
                color="error"
                variant="flat"
                class="oc-cta"
                :loading="actionBusy"
                @click="handleQuickDeny"
              >
                Confirm Deny
              </v-btn>
            </template>
          </template>
          <template v-else-if="selectedReservation.status === 'approved' && vehicles.length > 0">
            <v-btn
              color="primary"
              variant="outlined"
              class="oc-cta"
              :disabled="actionBusy"
              @click="enterReassignMode"
            >
              Reassign
            </v-btn>
          </template>
          <v-spacer />
          <v-btn variant="text" class="oc-cta" @click="detailDialogOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.weekly-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 1199px) {
  .weekly-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
}

@media (max-width: 639px) {
  .weekly-grid {
    grid-template-columns: 1fr;
  }
}

.weekly-grid__day {
  min-height: 280px;
}

.weekly-grid__day--today {
  border-color: rgb(var(--v-theme-primary)) !important;
}

.weekly-grid__header--today {
  background: rgba(var(--v-theme-primary), 0.08);
}

.weekly-grid__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px;
}

.calendar-event {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 9px;
  cursor: pointer;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-surface));
  border: 1px solid rgba(var(--v-theme-outline), 0.35);
  border-left-width: 4px;
  transition: background-color 0.15s ease;
}

.calendar-event:hover {
  background: rgb(var(--v-theme-surface-variant));
}

.calendar-event--approved {
  border-left-color: rgb(var(--v-theme-success));
}

.calendar-event--pending {
  background: rgba(var(--v-theme-warning), 0.04);
  border-style: dashed;
  border-left-style: solid;
  border-left-color: rgb(var(--v-theme-warning));
}

.calendar-event--pending:hover {
  background: rgba(var(--v-theme-warning), 0.1);
}

.calendar-event--in_progress {
  border-left-color: rgb(var(--v-theme-primary));
}

.calendar-event--completed {
  border-left-color: rgb(var(--v-theme-secondary));
  opacity: 0.85;
}

.calendar-event__time {
  font-size: clamp(0.6875rem, 0.78vw, 0.75rem);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgb(var(--v-theme-on-surface));
}

.calendar-event__vehicle {
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1.3;
  color: rgb(var(--v-theme-on-surface));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.calendar-event__destination {
  font-size: 0.76rem;
  line-height: 1.3;
  color: rgba(var(--v-theme-on-surface), 0.72);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.calendar-event__meta {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  font-size: 0.6875rem;
  line-height: 1.2;
  color: rgba(var(--v-theme-on-surface), 0.65);
  min-width: 0;
}

.calendar-event__status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-weight: 600;
  text-transform: capitalize;
}

.calendar-event__status--pending {
  color: rgb(var(--v-theme-warning));
}

.calendar-event__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.calendar-event__status--approved .calendar-event__dot {
  color: rgb(var(--v-theme-success));
}

.calendar-event__status--in_progress {
  color: rgb(var(--v-theme-primary));
}

.calendar-event__status--completed {
  color: rgb(var(--v-theme-secondary));
}

.calendar-event__area {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
