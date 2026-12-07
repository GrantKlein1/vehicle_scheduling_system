<script setup>
import { computed, nextTick, onMounted, ref } from "vue";
import { useDisplay } from "vuetify";
import { currentUser } from "../config/session.js";
import { isAnyAdmin } from "../config/roles.js";
import { formatDate } from "../config/vehicleDisplay.js";
import { createDriver, deleteDriver, listDrivers, updateDriver } from "../services/driverServices.js";

const display = useDisplay();
const canChangeDrivers = computed(() => isAnyAdmin(currentUser.value));

const drivers = ref([]);
const loaded = ref(false);
const loadError = ref("");
const selectedId = ref(null);
const search = ref("");
const detailCard = ref(null);
const snackbar = ref({ show: false, text: "", color: "success" });

const driverDialog = ref(false);
const driverMode = ref("add");
const editingId = ref(null);
const form = ref(emptyDriver());
const driverErrors = ref({});

const deleteDialog = ref(false);
const deletingDriver = ref(null);

const dialogTitle = computed(() => (driverMode.value === "add" ? "Add Driver" : "Edit Driver"));
const submitLabel = computed(() => (driverMode.value === "add" ? "Save" : "Update Driver"));

const FIELDS = [
  ["firstName", "First Name"],
  ["lastName", "Last Name"],
  ["driverLicenseNumber", "Driver License Number"],
  ["driverLicenseExpDate", "Driver License Expiration Date"],
  ["insuranceProvider", "Insurance Provider"],
  ["insuranceNumber", "Insurance Number"],
  ["approvedDate", "Approved Date"],
];

const DATE_FIELDS = ["driverLicenseExpDate", "approvedDate"];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const filteredDrivers = computed(() => {
  const query = String(search.value ?? "").trim().toLowerCase();
  if (!query) {
    return drivers.value;
  }
  return drivers.value.filter((driver) => {
    const haystack = [
      driverName(driver),
      driver.driverLicenseNumber,
      driver.insuranceProvider,
      driver.insuranceNumber,
      driver.status,
      driverStatusLabel(driver.status),
      dateOnly(driver.driverLicenseExpDate),
    ]
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
});

const selectedDriver = computed(
  () => drivers.value.find((driver) => driver.id === selectedId.value) ?? null
);

const detailFields = computed(() => {
  const driver = selectedDriver.value;
  if (!driver) {
    return [];
  }
  return [
    { label: "Status", value: driverStatusLabel(driver.status) },
    { label: "License number", value: driver.driverLicenseNumber },
    { label: "License expires", value: displayDate(driver.driverLicenseExpDate) },
    { label: "Insurance provider", value: driver.insuranceProvider },
    { label: "Insurance number", value: driver.insuranceNumber },
    { label: "Approved", value: displayDate(driver.approvedDate) },
  ];
});

function emptyDriver() {
  return {
    firstName: "",
    lastName: "",
    driverLicenseNumber: "",
    driverLicenseExpDate: "",
    insuranceProvider: "",
    insuranceNumber: "",
    approvedDate: "",
  };
}

function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function isRealDate(value) {
  if (typeof value !== "string" || !DATE_ONLY.test(value.trim())) {
    return false;
  }
  const trimmed = value.trim();
  const [year, month, day] = trimmed.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function dateOnly(value) {
  if (!value) {
    return "";
  }
  return String(value).slice(0, 10);
}

function displayDate(value) {
  const iso = dateOnly(value);
  if (!DATE_ONLY.test(iso)) {
    return iso || "None";
  }
  return formatDate(iso);
}

function driverName(driver) {
  return `${driver.firstName} ${driver.lastName}`;
}

function driverStatusLabel(status) {
  if (!status) {
    return "Unknown";
  }
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function driverStatusColor(status) {
  if (status === "valid") {
    return "success";
  }
  if (status === "expired") {
    return "error";
  }
  return "secondary";
}

function fieldMessage(key, value) {
  if (isBlank(value)) {
    return "Required field";
  }
  if (key === "lastName" && String(value).trim().length > 50) {
    return "Last Name cannot exceed 50 characters.";
  }
  if (DATE_FIELDS.includes(key) && !isRealDate(String(value))) {
    const label = FIELDS.find(([field]) => field === key)?.[1] ?? "Date";
    return `${label} must be a valid date.`;
  }
  return "";
}

function validateForm() {
  const errors = {};
  for (const [key] of FIELDS) {
    const message = fieldMessage(key, form.value[key]);
    errors[key] = message ? [message] : [];
  }
  driverErrors.value = errors;
  return Object.values(errors).some((messages) => messages.length > 0);
}

function driverPayload() {
  return {
    firstName: String(form.value.firstName).trim(),
    lastName: String(form.value.lastName).trim(),
    driverLicenseNumber: String(form.value.driverLicenseNumber).trim(),
    driverLicenseExpDate: String(form.value.driverLicenseExpDate).trim(),
    insuranceProvider: String(form.value.insuranceProvider).trim(),
    insuranceNumber: String(form.value.insuranceNumber).trim(),
    approvedDate: String(form.value.approvedDate).trim(),
  };
}

function notify(text, isError = false) {
  snackbar.value = {
    show: true,
    text,
    color: isError ? "error" : "success",
  };
}

function apiMessage(error) {
  return error?.response?.data?.message || "";
}

async function loadDrivers() {
  loadError.value = "";
  try {
    const response = await listDrivers();
    drivers.value = response.data;
    const stillThere = drivers.value.some((driver) => driver.id === selectedId.value);
    if (!stillThere) {
      selectedId.value = drivers.value[0]?.id ?? null;
    }
  } catch (error) {
    drivers.value = [];
    selectedId.value = null;
    loadError.value = apiMessage(error);
  } finally {
    loaded.value = true;
  }
}

async function selectDriver(id) {
  selectedId.value = id;
  if (display.smAndDown.value) {
    await nextTick();
    detailCard.value?.$el?.scrollIntoView?.({ behavior: "smooth" });
  }
}

function openAdd() {
  driverMode.value = "add";
  editingId.value = null;
  form.value = emptyDriver();
  driverErrors.value = {};
  driverDialog.value = true;
}

function openEdit() {
  const driver = selectedDriver.value;
  if (!driver) {
    return;
  }
  driverMode.value = "edit";
  editingId.value = driver.id;
  form.value = {
    firstName: driver.firstName,
    lastName: driver.lastName,
    driverLicenseNumber: driver.driverLicenseNumber,
    driverLicenseExpDate: dateOnly(driver.driverLicenseExpDate),
    insuranceProvider: driver.insuranceProvider,
    insuranceNumber: driver.insuranceNumber,
    approvedDate: dateOnly(driver.approvedDate),
  };
  driverErrors.value = {};
  driverDialog.value = true;
}

function openDelete() {
  if (!selectedDriver.value) {
    return;
  }
  deletingDriver.value = selectedDriver.value;
  deleteDialog.value = true;
}

async function saveDriver() {
  if (validateForm()) {
    return;
  }

  const body = driverPayload();
  try {
    if (driverMode.value === "add") {
      const response = await createDriver(body);
      driverDialog.value = false;
      selectedId.value = response.data?.id ?? null;
      await loadDrivers();
      notify("Driver added successfully!");
      return;
    }

    await updateDriver(editingId.value, body);
    driverDialog.value = false;
    await loadDrivers();
  } catch (error) {
    notify(apiMessage(error), true);
  }
}

async function confirmDelete() {
  const driverId = deletingDriver.value?.id;
  try {
    await deleteDriver(driverId);
    deleteDialog.value = false;
    deletingDriver.value = null;
    await loadDrivers();
  } catch (error) {
    notify(apiMessage(error), true);
  }
}

function cancelDelete() {
  deleteDialog.value = false;
  deletingDriver.value = null;
}

onMounted(loadDrivers);
</script>

<template>
  <v-container class="py-8">
    <div class="d-flex align-center mb-4">
      <h1 class="text-h4">Drivers</h1>
      <v-spacer />
      <v-btn
        v-if="canChangeDrivers"
        class="oc-cta"
        color="primary"
        type="button"
        @click="openAdd"
      >
        Add Driver
      </v-btn>
    </div>

    <v-alert v-if="loadError" type="error" class="mb-4">{{ loadError }}</v-alert>

    <v-card v-else-if="loaded && drivers.length === 0" class="record-panel" variant="outlined">
      <v-card-text class="text-center py-8">No drivers yet.</v-card-text>
    </v-card>

    <v-row v-else-if="drivers.length > 0">
      <v-col cols="12" md="4">
        <v-card class="record-panel" variant="outlined">
          <v-card-text class="pb-2">
            <v-text-field
              v-model="search"
              label="Search drivers"
              prepend-inner-icon="mdi-magnify"
              clearable
              density="compact"
              hide-details
            />
            <p class="text-caption mt-2 mb-0">{{ filteredDrivers.length }} drivers</p>
          </v-card-text>
          <v-list v-if="filteredDrivers.length > 0" class="driver-list record-list" nav>
            <v-list-item
              v-for="driver in filteredDrivers"
              :key="driver.id"
              class="driver-list-item"
              :active="driver.id === selectedId"
              color="on-surface"
              rounded="lg"
              @click="selectDriver(driver.id)"
            >
              <template #prepend>
                <v-avatar color="primary" variant="tonal">
                  <v-icon icon="mdi-account" />
                </v-avatar>
              </template>
              <v-list-item-title>{{ driverName(driver) }}</v-list-item-title>
              <v-list-item-subtitle>
                Expires {{ displayDate(driver.driverLicenseExpDate) }}
              </v-list-item-subtitle>
              <template #append>
                <v-chip
                  class="driver-status"
                  size="small"
                  :color="driverStatusColor(driver.status)"
                  variant="tonal"
                  :aria-label="`Status: ${driverStatusLabel(driver.status)}`"
                >
                  {{ driverStatusLabel(driver.status) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
          <p v-else class="text-body-2 px-4 pb-4">No drivers match your search.</p>
        </v-card>
      </v-col>

      <v-col cols="12" md="8">
        <v-card ref="detailCard" class="record-panel driver-detail" variant="outlined">
          <template v-if="selectedDriver">
            <v-card-item :title="driverName(selectedDriver)">
              <template #prepend>
                <v-avatar color="primary" variant="tonal">
                  <v-icon icon="mdi-account" />
                </v-avatar>
              </template>
              <template #subtitle>
                <v-chip
                  size="small"
                  :color="driverStatusColor(selectedDriver.status)"
                  variant="tonal"
                  :aria-label="`Status: ${driverStatusLabel(selectedDriver.status)}`"
                >
                  {{ driverStatusLabel(selectedDriver.status) }}
                </v-chip>
              </template>
              <template v-if="canChangeDrivers" #append>
                <v-btn icon variant="text" type="button" aria-label="Edit driver" @click="openEdit">
                  <v-icon icon="mdi-pencil" />
                </v-btn>
                <v-btn icon variant="text" type="button" aria-label="Delete driver" @click="openDelete">
                  <v-icon icon="mdi-delete" />
                </v-btn>
              </template>
            </v-card-item>

            <v-card-text>
              <v-row>
                <v-col cols="12" sm="6">
                  <v-sheet color="surface-variant" rounded="lg" class="pa-3">
                    <div class="text-caption text-medium-emphasis">License expires</div>
                    <div class="text-h6">{{ displayDate(selectedDriver.driverLicenseExpDate) }}</div>
                    <div class="text-caption">{{ selectedDriver.driverLicenseNumber }}</div>
                  </v-sheet>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-sheet color="surface-variant" rounded="lg" class="pa-3">
                    <div class="text-caption text-medium-emphasis">Insurance</div>
                    <div class="text-h6">{{ selectedDriver.insuranceProvider }}</div>
                    <div class="text-caption">{{ selectedDriver.insuranceNumber }}</div>
                  </v-sheet>
                </v-col>
              </v-row>

              <h2 class="text-subtitle-1 mt-4 mb-2">Details</h2>
              <v-row>
                <v-col v-for="field in detailFields" :key="field.label" cols="6" sm="4">
                  <div class="text-caption text-medium-emphasis">{{ field.label }}</div>
                  <div class="text-body-1">{{ field.value }}</div>
                </v-col>
              </v-row>
            </v-card-text>
          </template>
          <v-card-text v-else>Select a driver to see license and insurance details.</v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="driverDialog" max-width="720">
      <v-card>
        <v-card-title>{{ dialogTitle }}</v-card-title>
        <v-card-text>
          <v-form @submit.prevent="saveDriver">
            <v-row>
              <v-col v-for="[key, label] in FIELDS" :key="key" cols="12" sm="6">
                <v-text-field
                  v-model="form[key]"
                  :label="label"
                  :type="DATE_FIELDS.includes(key) ? 'date' : 'text'"
                  :error-messages="driverErrors[key]"
                />
              </v-col>
              <v-col cols="12">
                <p class="text-body-2 mb-0">
                  Status is set from the approved date. The license expiration date is checked too. It stays valid for one year after approval, then becomes expired. It also becomes expired after the license expiration date.
                </p>
              </v-col>
            </v-row>
          </v-form>
        </v-card-text>
        <v-card-actions class="record-dialog-actions">
          <v-spacer />
          <v-btn
            class="record-dialog-actions__btn"
            variant="outlined"
            color="primary"
            :slim="false"
            type="button"
            @click="driverDialog = false"
          >
            Cancel
          </v-btn>
          <v-btn
            class="oc-cta record-dialog-actions__btn"
            color="primary"
            variant="flat"
            :slim="false"
            type="button"
            @click="saveDriver"
          >
            {{ submitLabel }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="deleteDialog" max-width="480">
      <v-card>
        <v-card-title>Delete this driver?</v-card-title>
        <v-card-text v-if="deletingDriver">
          Delete {{ driverName(deletingDriver) }} from the driver list?
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" type="button" @click="cancelDelete">Cancel</v-btn>
          <v-btn class="oc-cta" color="primary" type="button" @click="confirmDelete">Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color">{{ snackbar.text }}</v-snackbar>
  </v-container>
</template>

<style scoped>
.record-panel {
  color: rgb(var(--v-theme-on-surface));
  border-color: rgb(var(--v-theme-outline));
}

.driver-status {
  flex-shrink: 0;
}

.record-dialog-actions {
  align-items: center;
}

.record-dialog-actions :deep(.record-dialog-actions__btn) {
  flex: 0 0 10.75rem;
  width: 10.75rem;
  height: 36px;
  min-height: 36px;
  padding-inline: 16px;
  font-size: 0.875rem !important;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
  text-transform: none;
}

@media (min-width: 960px) {
  .record-list {
    max-height: calc(100vh - 220px);
    overflow-y: auto;
  }
}
</style>
