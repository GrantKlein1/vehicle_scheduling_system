<script setup>
import { computed, ref, watch } from "vue";
import VehicleIcon from "../vehicles/VehicleIcon.vue";
import { formatDateTime, requestorLabel } from "../../config/managementHelpers.js";
import { SERVICE_OPTIONS } from "../../config/vehicleCatalog.js";
import {
  formatDate,
  formatMileage,
  todayIso,
  vehicleStatusColor,
  vehicleStatusLabel,
  vehicleTitle,
} from "../../config/vehicleDisplay.js";
import { updateServiceRequest } from "../../services/adminServices.js";
import { logService, updateVehicleStatus } from "../../services/vehicleServices.js";

const VEHICLE_STATUS_ITEMS = [
  { title: "Available", value: "available" },
  { title: "Checked Out", value: "checked_out" },
  { title: "In Repair", value: "in_repair" },
  { title: "Out of Service", value: "out_of_service" },
];

const props = defineProps({
  vehicles: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isAreaAdmin: { type: Boolean, default: false },
});

const emit = defineEmits(["updated", "notify"]);

const scopeFilter = ref("needs_service");
const search = ref("");
const areaFilter = ref(null);
const selectedVehicleId = ref(null);

const notesDrafts = ref({});
const savingRequestId = ref(null);
const statusDraft = ref("available");
const savingVehicleStatus = ref(false);

const closeDialogOpen = ref(false);
const closeTarget = ref(null);
const closeNotes = ref("");
const closeVehicleStatus = ref("");
const closeLogService = ref(false);
const closeServiceEntry = ref({
  entryDate: todayIso(),
  servicePerformed: "",
  comments: "",
});
const closingRequest = ref(false);

const quickService = ref({
  entryDate: todayIso(),
  servicePerformed: "",
  comments: "",
});
const quickServiceError = ref("");
const loggingService = ref(false);

const postServiceDialogOpen = ref(false);
const postServiceTarget = ref(null);
const postServiceNextStatus = ref("available");
const postServiceCloseIds = ref([]);
const savingPostService = ref(false);

const areaOptions = computed(() => {
  const names = new Set(props.vehicles.map((v) => v.areaAssigned).filter(Boolean));
  return [...names].sort((a, b) => a.localeCompare(b));
});

const areaScopedVehicles = computed(() => {
  if (props.isAreaAdmin || !areaFilter.value) {
    return props.vehicles;
  }
  return props.vehicles.filter((v) => v.areaAssigned === areaFilter.value);
});

const scopeCounts = computed(() => {
  const list = areaScopedVehicles.value;
  return {
    needs_service: list.filter((v) => v.needsServicing).length,
    open_requests: list.filter((v) => Number(v.openServiceRequestCount) > 0).length,
    repair_status: list.filter(
      (v) => v.status === "in_repair" || v.status === "out_of_service"
    ).length,
    all: list.length,
  };
});

const hasActiveFilters = computed(() =>
  Boolean(
    search.value.trim() ||
      (!props.isAreaAdmin && areaFilter.value) ||
      scopeFilter.value !== "all"
  )
);

function resetFilters() {
  search.value = "";
  areaFilter.value = null;
  scopeFilter.value = "all";
}

const filteredVehicles = computed(() => {
  const q = search.value.trim().toLowerCase();
  return props.vehicles.filter((vehicle) => {
    if (!props.isAreaAdmin && areaFilter.value && vehicle.areaAssigned !== areaFilter.value) {
      return false;
    }

    if (scopeFilter.value === "needs_service" && !vehicle.needsServicing) {
      return false;
    }
    if (scopeFilter.value === "open_requests" && Number(vehicle.openServiceRequestCount) === 0) {
      return false;
    }
    if (
      scopeFilter.value === "repair_status" &&
      vehicle.status !== "in_repair" &&
      vehicle.status !== "out_of_service"
    ) {
      return false;
    }

    if (q) {
      const requestText = (vehicle.serviceRequests || [])
        .map((r) => `${r.request || ""} ${r.details || ""} ${r.notes || ""}`)
        .join(" ");
      const haystack = [
        vehicle.make,
        vehicle.model,
        vehicle.year,
        vehicle.category,
        vehicle.areaAssigned,
        vehicle.licensePlateNumber,
        vehicle.vin,
        requestText,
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
});

const selectedVehicle = computed(
  () => filteredVehicles.value.find((v) => v.id === selectedVehicleId.value) ?? null
);

const openRequests = computed(() =>
  (selectedVehicle.value?.serviceRequests || []).filter((r) => r.status !== "closed")
);

const closedRequests = computed(() =>
  (selectedVehicle.value?.serviceRequests || []).filter((r) => r.status === "closed")
);

const latestMileage = computed(() => {
  const logs = selectedVehicle.value?.mileageLogs || [];
  return logs.length > 0 ? logs[0] : null;
});

const statusDirty = computed(
  () =>
    Boolean(selectedVehicle.value) &&
    statusDraft.value !== (selectedVehicle.value.status || "available")
);

function isNotesDirty(request) {
  return String(notesDrafts.value[request.id] ?? "") !== String(request.notes ?? "");
}

watch(
  filteredVehicles,
  (list) => {
    if (list.length === 0) {
      selectedVehicleId.value = null;
      return;
    }
    if (!selectedVehicleId.value || !list.some((v) => v.id === selectedVehicleId.value)) {
      selectedVehicleId.value = list[0].id;
    }
  },
  { immediate: true }
);

watch(
  selectedVehicle,
  (vehicle) => {
    if (!vehicle) return;
    statusDraft.value = vehicle.status || "available";
    const nextDrafts = { ...notesDrafts.value };
    for (const req of vehicle.serviceRequests || []) {
      nextDrafts[req.id] = req.notes ?? "";
    }
    notesDrafts.value = nextDrafts;
  },
  { immediate: true }
);

function selectVehicle(vehicle) {
  selectedVehicleId.value = vehicle.id;
}

async function saveVehicleStatus() {
  if (!selectedVehicle.value) return;
  const targetVehicle = selectedVehicle.value;
  const nextStatus = statusDraft.value;
  savingVehicleStatus.value = true;
  try {
    await updateVehicleStatus(targetVehicle.id, nextStatus);
    emit("notify", {
      text: `${vehicleTitle(targetVehicle)} marked ${vehicleStatusLabel(nextStatus)}.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to update vehicle status.",
      color: "error",
    });
  } finally {
    savingVehicleStatus.value = false;
  }
}

async function saveNotes(request) {
  savingRequestId.value = request.id;
  try {
    await updateServiceRequest(request.id, {
      notes: notesDrafts.value[request.id] ?? "",
    });
    emit("notify", { text: "Service request notes saved.", color: "success" });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to save notes.",
      color: "error",
    });
  } finally {
    savingRequestId.value = null;
  }
}

function openCloseDialog(request) {
  closeTarget.value = request;
  closeNotes.value = notesDrafts.value[request.id] ?? request.notes ?? "";
  closeVehicleStatus.value =
    selectedVehicle.value &&
    selectedVehicle.value.status !== "available" &&
    openRequests.value.length <= 1
      ? "available"
      : "";
  closeLogService.value = false;
  closeServiceEntry.value = {
    entryDate: todayIso(),
    servicePerformed: request.request || "",
    comments: closeNotes.value || "",
  };
  closeDialogOpen.value = true;
}

async function confirmCloseRequest() {
  if (!closeTarget.value) return;
  if (closeLogService.value && !String(closeServiceEntry.value.servicePerformed || "").trim()) {
    emit("notify", {
      text: "Enter the service performed to log service.",
      color: "error",
    });
    return;
  }

  closingRequest.value = true;
  try {
    const payload = {
      status: "closed",
      notes: closeNotes.value,
      ...(closeVehicleStatus.value ? { vehicleStatus: closeVehicleStatus.value } : {}),
      ...(closeLogService.value
        ? {
            serviceLog: {
              entryDate: closeServiceEntry.value.entryDate,
              servicePerformed: String(closeServiceEntry.value.servicePerformed).trim(),
              comments: String(closeServiceEntry.value.comments || "").trim() || null,
            },
          }
        : {}),
    };
    await updateServiceRequest(closeTarget.value.id, payload);
    closeDialogOpen.value = false;
    emit("notify", { text: "Service request closed.", color: "success" });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to close service request.",
      color: "error",
    });
  } finally {
    closingRequest.value = false;
  }
}

async function reopenRequest(request) {
  savingRequestId.value = request.id;
  try {
    await updateServiceRequest(request.id, { status: "open" });
    emit("notify", { text: "Service request reopened.", color: "success" });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to reopen service request.",
      color: "error",
    });
  } finally {
    savingRequestId.value = null;
  }
}

async function submitQuickService() {
  if (!selectedVehicle.value) return;
  const targetVehicle = selectedVehicle.value;
  const servicePerformed = String(quickService.value.servicePerformed || "").trim();
  if (!servicePerformed) {
    quickServiceError.value = "Service performed is required.";
    return;
  }
  quickServiceError.value = "";

  const previousStatus = targetVehicle.status || "available";
  const vehicleOpenRequests = openRequests.value.map((r) => ({ ...r }));
  const shouldPrompt = previousStatus !== "available" || vehicleOpenRequests.length > 0;

  loggingService.value = true;
  try {
    await logService(targetVehicle.id, {
      entryDate: quickService.value.entryDate,
      servicePerformed,
      comments: String(quickService.value.comments || "").trim() || null,
    });
    quickService.value = {
      entryDate: todayIso(),
      servicePerformed: "",
      comments: "",
    };
    emit("notify", { text: "Service logged successfully!", color: "success" });
    emit("updated");

    if (shouldPrompt) {
      postServiceTarget.value = {
        vehicleId: targetVehicle.id,
        vehicleTitle: vehicleTitle(targetVehicle),
        previousStatus,
        servicePerformed,
        openRequests: vehicleOpenRequests,
      };
      postServiceNextStatus.value =
        previousStatus === "in_repair" || previousStatus === "out_of_service"
          ? "available"
          : previousStatus;
      postServiceCloseIds.value = [];
      postServiceDialogOpen.value = true;
    }
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to log service.",
      color: "error",
    });
  } finally {
    loggingService.value = false;
  }
}

const postServiceHasChanges = computed(() => {
  if (!postServiceTarget.value) return false;
  return (
    postServiceNextStatus.value !== postServiceTarget.value.previousStatus ||
    postServiceCloseIds.value.length > 0
  );
});

const postServiceConfirmLabel = computed(() => {
  if (!postServiceTarget.value) return "Save Changes";
  const statusChanged = postServiceNextStatus.value !== postServiceTarget.value.previousStatus;
  if (
    statusChanged &&
    postServiceNextStatus.value === "available" &&
    postServiceCloseIds.value.length === 0
  ) {
    return "Mark Available";
  }
  if (!postServiceHasChanges.value) {
    return "Done";
  }
  return "Save Changes";
});

async function confirmPostServiceUpdate() {
  if (!postServiceTarget.value) {
    postServiceDialogOpen.value = false;
    return;
  }
  const target = postServiceTarget.value;
  const nextStatus = postServiceNextStatus.value;
  const statusChanged = nextStatus !== target.previousStatus;
  const closeIds = [...postServiceCloseIds.value];

  if (!statusChanged && closeIds.length === 0) {
    postServiceDialogOpen.value = false;
    return;
  }

  savingPostService.value = true;
  try {
    if (closeIds.length > 0) {
      await updateServiceRequest(closeIds[0], {
        status: "closed",
        ...(statusChanged ? { vehicleStatus: nextStatus } : {}),
      });
      if (closeIds.length > 1) {
        await Promise.all(
          closeIds.slice(1).map((id) => updateServiceRequest(id, { status: "closed" }))
        );
      }
    } else if (statusChanged) {
      await updateVehicleStatus(target.vehicleId, nextStatus);
    }

    postServiceDialogOpen.value = false;
    const parts = [];
    if (statusChanged) {
      parts.push(`marked ${vehicleStatusLabel(nextStatus)}`);
    }
    if (closeIds.length > 0) {
      parts.push(`closed ${closeIds.length} ${closeIds.length === 1 ? "request" : "requests"}`);
    }
    emit("notify", {
      text: `${target.vehicleTitle}: ${parts.join(" and ")}.`,
      color: "success",
    });
    emit("updated");
  } catch (err) {
    emit("notify", {
      text: err?.response?.data?.message || "Failed to apply post-service updates.",
      color: "error",
    });
  } finally {
    savingPostService.value = false;
  }
}
</script>

<template>
  <div>
    <v-card variant="outlined" class="pa-4 mb-6">
      <div class="d-flex align-center justify-space-between flex-wrap ga-4">
        <v-chip-group
          v-model="scopeFilter"
          mandatory
          selected-class="text-primary font-weight-bold"
        >
          <v-chip value="needs_service" filter variant="tonal">
            Needs Servicing ({{ scopeCounts.needs_service }})
          </v-chip>
          <v-chip value="open_requests" filter variant="tonal">
            Open Requests ({{ scopeCounts.open_requests }})
          </v-chip>
          <v-chip value="repair_status" filter variant="tonal">
            In Repair / Out of Service ({{ scopeCounts.repair_status }})
          </v-chip>
          <v-chip value="all" filter variant="tonal">
            All Vehicles ({{ scopeCounts.all }})
          </v-chip>
        </v-chip-group>

        <div class="d-flex align-center flex-wrap ga-3">
          <v-select
            v-if="!isAreaAdmin"
            v-model="areaFilter"
            :items="areaOptions"
            label="Area"
            density="compact"
            variant="outlined"
            hide-details
            clearable
            style="min-width: 180px;"
          />
          <v-text-field
            v-model="search"
            density="compact"
            variant="outlined"
            placeholder="Search vehicles or requests..."
            prepend-inner-icon="mdi-magnify"
            hide-details
            clearable
            style="min-width: 240px;"
          />
        </div>
      </div>
    </v-card>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />

    <v-row>
      <v-col cols="12" md="5" lg="4">
        <v-card variant="outlined">
          <v-list v-if="filteredVehicles.length > 0" lines="two">
            <v-list-item
              v-for="vehicle in filteredVehicles"
              :key="vehicle.id"
              :active="vehicle.id === selectedVehicleId"
              color="primary"
              rounded="lg"
              @click="selectVehicle(vehicle)"
            >
              <template #prepend>
                <VehicleIcon :category="vehicle.category" />
              </template>

              <v-list-item-title class="font-weight-medium">
                {{ vehicleTitle(vehicle) }}
              </v-list-item-title>

              <v-list-item-subtitle>
                {{ vehicle.areaAssigned }} •
                {{ vehicle.openServiceRequestCount }} open
                {{ vehicle.openServiceRequestCount === 1 ? "request" : "requests" }}
              </v-list-item-subtitle>

              <template #append>
                <v-chip
                  size="x-small"
                  :color="vehicleStatusColor(vehicle.status)"
                  variant="tonal"
                >
                  {{ vehicleStatusLabel(vehicle.status) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>

          <div v-else class="pa-8 text-center text-medium-emphasis">
            <div>No vehicles match this maintenance filter.</div>
            <v-btn
              v-if="hasActiveFilters"
              variant="text"
              color="primary"
              size="small"
              class="oc-cta mt-2"
              @click="resetFilters"
            >
              Show All Vehicles
            </v-btn>
          </div>
        </v-card>
      </v-col>

      <v-col cols="12" md="7" lg="8">
        <v-card v-if="selectedVehicle" variant="outlined" class="pa-6">
          <div class="d-flex align-center justify-space-between flex-wrap ga-4 mb-4">
            <div class="d-flex align-center ga-3">
              <VehicleIcon :category="selectedVehicle.category" />
              <div>
                <h2 class="text-h5 font-weight-bold">{{ vehicleTitle(selectedVehicle) }}</h2>
                <div class="d-flex align-center flex-wrap ga-2 mt-1">
                  <v-chip size="small" color="primary" variant="tonal">
                    {{ selectedVehicle.areaAssigned }}
                  </v-chip>
                  <v-chip
                    size="small"
                    :color="vehicleStatusColor(selectedVehicle.status)"
                    variant="tonal"
                  >
                    {{ vehicleStatusLabel(selectedVehicle.status) }}
                  </v-chip>
                  <span v-if="selectedVehicle.licensePlateNumber" class="text-caption text-medium-emphasis">
                    Plate: {{ selectedVehicle.licensePlateNumber }}
                  </span>
                  <span v-if="latestMileage" class="text-caption text-medium-emphasis">
                    · Latest: {{ formatMileage(latestMileage.currentMileage) }}
                  </span>
                </div>
              </div>
            </div>

            <div class="d-flex align-center ga-2">
              <v-select
                v-model="statusDraft"
                :items="VEHICLE_STATUS_ITEMS"
                item-title="title"
                item-value="value"
                label="Vehicle status"
                density="compact"
                variant="outlined"
                hide-details
                style="min-width: 170px;"
              />
              <v-btn
                color="primary"
                variant="flat"
                size="small"
                class="oc-cta"
                :disabled="!statusDirty"
                :loading="savingVehicleStatus"
                @click="saveVehicleStatus"
              >
                Update Status
              </v-btn>
            </div>
          </div>

          <v-divider class="my-4" />

          <h3 class="text-subtitle-1 font-weight-bold mb-3">
            Active Service Requests ({{ openRequests.length }})
          </h3>

          <div v-if="openRequests.length === 0" class="text-body-2 text-medium-emphasis mb-4">
            No active service requests for this vehicle.
          </div>

          <v-card
            v-for="request in openRequests"
            :key="request.id"
            variant="outlined"
            class="pa-4 mb-3"
          >
            <div class="d-flex align-start justify-space-between flex-wrap ga-2 mb-2">
              <div>
                <div class="d-flex align-center ga-2">
                  <span class="text-subtitle-1 font-weight-bold">{{ request.request }}</span>
                  <v-chip size="x-small" color="warning" variant="tonal">Open</v-chip>
                </div>
                <div class="text-caption text-medium-emphasis">
                  Reservation #{{ request.reservationId }} · Reported by
                  {{ requestorLabel(request) }} on {{ formatDateTime(request.createdAt) }}
                </div>
              </div>
            </div>

            <p v-if="request.details" class="text-body-2 mb-3">
              {{ request.details }}
            </p>

            <v-textarea
              v-model="notesDrafts[request.id]"
              label="Maintenance notes"
              rows="2"
              density="compact"
              variant="outlined"
              hide-details
              class="mb-3"
            />

            <div class="d-flex align-center flex-wrap ga-2">
              <v-btn
                color="primary"
                variant="outlined"
                size="small"
                class="oc-cta"
                :disabled="!isNotesDirty(request)"
                :loading="savingRequestId === request.id"
                @click="saveNotes(request)"
              >
                Save Notes
              </v-btn>
              <v-btn
                color="success"
                variant="flat"
                size="small"
                class="oc-cta"
                prepend-icon="mdi-check-circle-outline"
                :disabled="savingRequestId === request.id"
                @click="openCloseDialog(request)"
              >
                Close Request
              </v-btn>
            </div>
          </v-card>

          <template v-if="closedRequests.length > 0">
            <v-divider class="my-4" />
            <v-expansion-panels variant="accordion">
              <v-expansion-panel elevation="0">
                <v-expansion-panel-title class="px-2 text-subtitle-2 font-weight-bold">
                  Closed Service Requests ({{ closedRequests.length }})
                </v-expansion-panel-title>
                <v-expansion-panel-text class="px-0 pt-2">
                  <v-card
                    v-for="request in closedRequests"
                    :key="`closed-${request.id}`"
                    variant="outlined"
                    class="pa-3 mb-2"
                  >
                    <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                      <div>
                        <div class="d-flex align-center ga-2">
                          <span class="text-body-2 font-weight-bold">{{ request.request }}</span>
                          <v-chip size="x-small" color="success" variant="tonal">Closed</v-chip>
                        </div>
                        <div class="text-caption text-medium-emphasis">
                          Closed {{ formatDateTime(request.closedAt) }}
                          <span v-if="request.closedBy">by {{ requestorLabel(request.closedBy) }}</span>
                        </div>
                        <div v-if="request.notes" class="text-body-2 mt-1">
                          <strong>Notes:</strong> {{ request.notes }}
                        </div>
                      </div>
                      <v-btn
                        size="small"
                        variant="text"
                        color="primary"
                        class="oc-cta"
                        :loading="savingRequestId === request.id"
                        @click="reopenRequest(request)"
                      >
                        Reopen
                      </v-btn>
                    </div>
                  </v-card>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </template>

          <v-divider class="my-4" />
          <h3 class="text-subtitle-1 font-weight-bold mb-3">Log Service</h3>
          <v-row density="comfortable">
            <v-col cols="12" sm="4">
              <v-text-field
                v-model="quickService.entryDate"
                label="Service date"
                type="date"
                :max="todayIso()"
                density="compact"
                variant="outlined"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" sm="8">
              <v-combobox
                v-model="quickService.servicePerformed"
                :items="SERVICE_OPTIONS"
                label="Service performed"
                density="compact"
                variant="outlined"
                :error-messages="quickServiceError"
                hide-details="auto"
                @update:model-value="quickServiceError = ''"
              />
            </v-col>
            <v-col cols="12">
              <v-text-field
                v-model="quickService.comments"
                label="Service comments (optional)"
                density="compact"
                variant="outlined"
                hide-details
              />
            </v-col>
          </v-row>
          <div class="mt-3">
            <v-btn
              color="primary"
              variant="flat"
              size="small"
              class="oc-cta"
              :loading="loggingService"
              @click="submitQuickService"
            >
              Log Service
            </v-btn>
          </div>

          <template v-if="(selectedVehicle.serviceLogs || []).length > 0">
            <v-table density="compact" class="mt-4">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Service</th>
                  <th>Comments</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in selectedVehicle.serviceLogs" :key="`log-${entry.id}`">
                  <td>{{ formatDate(entry.entryDate) }}</td>
                  <td>{{ entry.servicePerformed }}</td>
                  <td>{{ entry.comments || "—" }}</td>
                </tr>
              </tbody>
            </v-table>
          </template>
        </v-card>

        <v-card v-else variant="outlined" class="pa-8 text-center text-medium-emphasis">
          Select a vehicle to view service requests and maintenance notes.
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="closeDialogOpen" max-width="520">
      <v-card v-if="closeTarget">
        <v-card-title class="text-h6 font-weight-bold">
          Close Service Request
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">
            Closing <strong>{{ closeTarget.request }}</strong> for
            <strong>{{ selectedVehicle ? vehicleTitle(selectedVehicle) : "" }}</strong>.
          </p>

          <v-textarea
            v-model="closeNotes"
            label="Resolution notes"
            rows="3"
            variant="outlined"
            class="mb-3"
          />

          <v-select
            v-model="closeVehicleStatus"
            :items="[{ title: 'Keep current status', value: '' }, ...VEHICLE_STATUS_ITEMS]"
            item-title="title"
            item-value="value"
            label="Update vehicle status"
            variant="outlined"
            density="compact"
            :hint="
              openRequests.length > 1
                ? `${openRequests.length - 1} other open service ${openRequests.length - 1 === 1 ? 'request remains' : 'requests remain'} on this vehicle.`
                : undefined
            "
            :persistent-hint="openRequests.length > 1"
            class="mb-2"
          />

          <v-checkbox
            v-model="closeLogService"
            label="Also record a service log entry"
            density="compact"
            hide-details
          />

          <div v-if="closeLogService" class="mt-3">
            <v-text-field
              v-model="closeServiceEntry.entryDate"
              label="Service date"
              type="date"
              :max="todayIso()"
              density="compact"
              variant="outlined"
              class="mb-2"
            />
            <v-combobox
              v-model="closeServiceEntry.servicePerformed"
              :items="SERVICE_OPTIONS"
              label="Service performed"
              density="compact"
              variant="outlined"
              class="mb-2"
            />
            <v-text-field
              v-model="closeServiceEntry.comments"
              label="Service log comments"
              density="compact"
              variant="outlined"
            />
          </div>
        </v-card-text>
        <v-card-actions class="px-6 pb-4">
          <v-spacer />
          <v-btn variant="text" class="oc-cta" @click="closeDialogOpen = false">Cancel</v-btn>
          <v-btn
            color="success"
            variant="flat"
            class="oc-cta"
            :loading="closingRequest"
            @click="confirmCloseRequest"
          >
            Confirm Close
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="postServiceDialogOpen" max-width="480">
      <v-card v-if="postServiceTarget">
        <v-card-title class="text-h6 font-weight-bold">
          Service Logged
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">
            Logged <strong>{{ postServiceTarget.servicePerformed }}</strong> for
            <strong>{{ postServiceTarget.vehicleTitle }}</strong>.
            Current status:
            <v-chip
              size="x-small"
              :color="vehicleStatusColor(postServiceTarget.previousStatus)"
              variant="tonal"
              class="ml-1"
            >
              {{ vehicleStatusLabel(postServiceTarget.previousStatus) }}
            </v-chip>
          </p>

          <v-select
            v-model="postServiceNextStatus"
            :items="VEHICLE_STATUS_ITEMS"
            item-title="title"
            item-value="value"
            label="Vehicle status"
            density="compact"
            variant="outlined"
            hide-details
          />

          <div v-if="postServiceTarget.openRequests.length > 0" class="mt-4">
            <div class="text-caption font-weight-bold text-medium-emphasis mb-1">
              Close resolved service requests?
            </div>
            <v-checkbox
              v-for="req in postServiceTarget.openRequests"
              :key="`post-sr-${req.id}`"
              v-model="postServiceCloseIds"
              :value="req.id"
              :label="req.request"
              density="compact"
              hide-details
            />
          </div>
        </v-card-text>
        <v-card-actions class="px-6 pb-4 ga-2">
          <v-spacer />
          <v-btn
            variant="text"
            class="oc-cta"
            :disabled="savingPostService"
            @click="postServiceDialogOpen = false"
          >
            Keep as {{ vehicleStatusLabel(postServiceTarget.previousStatus) }}
          </v-btn>
          <v-btn
            :color="postServiceNextStatus === 'available' ? 'success' : 'primary'"
            variant="flat"
            class="oc-cta"
            :loading="savingPostService"
            @click="confirmPostServiceUpdate"
          >
            {{ postServiceConfirmLabel }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
