<script setup>
import { computed, nextTick, onMounted, ref } from "vue";
import { useDisplay } from "vuetify";
import { currentUser } from "../config/session.js";
import { isAnyAdmin, isAreaAdmin, isSystemAdmin, ROLES } from "../config/roles.js";
import {
  createDestination,
  deleteDestination,
  listDestinations,
  updateDestination,
} from "../services/destinationServices.js";

const display = useDisplay();
const canEdit = computed(
  () =>
    isSystemAdmin(currentUser.value) ||
    isAreaAdmin(currentUser.value) ||
    currentUser.value?.role === ROLES.MAINTENANCE
);
const canDelete = computed(() => isAnyAdmin(currentUser.value));

const destinations = ref([]);
const loaded = ref(false);
const loadError = ref("");
const selectedId = ref(null);
const search = ref("");
const detailCard = ref(null);
const snackbar = ref({ show: false, text: "", color: "success" });

const destinationDialog = ref(false);
const destinationMode = ref("add");
const editingId = ref(null);
const form = ref(emptyDestination());
const destinationErrors = ref({});

const deleteDialog = ref(false);
const deletingDestination = ref(null);

const dialogTitle = computed(() =>
  destinationMode.value === "add" ? "Add Destination" : "Edit Destination"
);
const submitLabel = computed(() =>
  destinationMode.value === "add" ? "Save" : "Update Destination"
);

const FIELDS = [
  ["name", "Name"],
  ["addressLine1", "Address Line 1"],
  ["addressLine2", "Address Line 2"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "Zip"],
];

const REQUIRED = ["name", "addressLine1", "city", "state", "zip"];

const filteredDestinations = computed(() => {
  const query = String(search.value ?? "").trim().toLowerCase();
  if (!query) {
    return destinations.value;
  }
  return destinations.value.filter((destination) => {
    const haystack = [
      destination.name,
      destination.addressLine1,
      destination.addressLine2,
      destination.city,
      destination.state,
      destination.zip,
    ]
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
});

const selectedDestination = computed(
  () => destinations.value.find((destination) => destination.id === selectedId.value) ?? null
);

const detailFields = computed(() => {
  const destination = selectedDestination.value;
  if (!destination) {
    return [];
  }
  return [
    { label: "Address line 1", value: destination.addressLine1 },
    { label: "Address line 2", value: destination.addressLine2 || "None" },
    { label: "City", value: destination.city },
    { label: "State", value: destination.state },
    { label: "Zip", value: destination.zip },
  ];
});

function emptyDestination() {
  return {
    name: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    zip: "",
  };
}

function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function placeLabel(destination) {
  return [destination.city, destination.state].filter(Boolean).join(", ");
}

function streetLabel(destination) {
  return [destination.addressLine1, destination.addressLine2].filter(Boolean).join(", ");
}

function validateForm() {
  const errors = {};
  for (const [key] of FIELDS) {
    errors[key] = REQUIRED.includes(key) && isBlank(form.value[key]) ? ["Required field"] : [];
  }
  destinationErrors.value = errors;
  return Object.values(errors).some((messages) => messages.length > 0);
}

function destinationPayload() {
  return {
    name: String(form.value.name).trim(),
    addressLine1: String(form.value.addressLine1).trim(),
    addressLine2: String(form.value.addressLine2 ?? "").trim(),
    city: String(form.value.city).trim(),
    state: String(form.value.state).trim(),
    zip: String(form.value.zip).trim(),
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

async function loadDestinations() {
  loadError.value = "";
  try {
    const response = await listDestinations();
    destinations.value = response.data;
    const stillThere = destinations.value.some((destination) => destination.id === selectedId.value);
    if (!stillThere) {
      selectedId.value = destinations.value[0]?.id ?? null;
    }
  } catch (error) {
    destinations.value = [];
    selectedId.value = null;
    loadError.value = apiMessage(error);
  } finally {
    loaded.value = true;
  }
}

async function selectDestination(id) {
  selectedId.value = id;
  if (display.smAndDown.value) {
    await nextTick();
    detailCard.value?.$el?.scrollIntoView?.({ behavior: "smooth" });
  }
}

function openAdd() {
  destinationMode.value = "add";
  editingId.value = null;
  form.value = emptyDestination();
  destinationErrors.value = {};
  destinationDialog.value = true;
}

function openEdit() {
  const destination = selectedDestination.value;
  if (!destination) {
    return;
  }
  destinationMode.value = "edit";
  editingId.value = destination.id;
  form.value = {
    name: destination.name,
    addressLine1: destination.addressLine1,
    addressLine2: destination.addressLine2 ?? "",
    city: destination.city,
    state: destination.state,
    zip: destination.zip,
  };
  destinationErrors.value = {};
  destinationDialog.value = true;
}

function openDelete() {
  if (!selectedDestination.value) {
    return;
  }
  deletingDestination.value = selectedDestination.value;
  deleteDialog.value = true;
}

async function saveDestination() {
  if (validateForm()) {
    return;
  }

  const body = destinationPayload();
  try {
    if (destinationMode.value === "add") {
      const response = await createDestination(body);
      destinationDialog.value = false;
      selectedId.value = response.data?.id ?? null;
      await loadDestinations();
      notify("Destination added successfully!");
      return;
    }

    await updateDestination(editingId.value, body);
    destinationDialog.value = false;
    await loadDestinations();
  } catch (error) {
    notify(apiMessage(error), true);
  }
}

async function confirmDelete() {
  const destinationId = deletingDestination.value?.id;
  try {
    await deleteDestination(destinationId);
    deleteDialog.value = false;
    deletingDestination.value = null;
    await loadDestinations();
  } catch (error) {
    notify(apiMessage(error), true);
  }
}

function cancelDelete() {
  deleteDialog.value = false;
  deletingDestination.value = null;
}

onMounted(loadDestinations);
</script>

<template>
  <v-container class="py-8">
    <div class="d-flex align-center mb-4">
      <h1 class="text-h4">Destinations</h1>
      <v-spacer />
      <v-btn class="oc-cta" color="primary" type="button" @click="openAdd">Add Destination</v-btn>
    </div>

    <v-alert v-if="loadError" type="error" class="mb-4">{{ loadError }}</v-alert>

    <v-card v-else-if="loaded && destinations.length === 0" class="record-panel" variant="outlined">
      <v-card-text class="text-center py-8">No destinations yet.</v-card-text>
    </v-card>

    <v-row v-else-if="destinations.length > 0">
      <v-col cols="12" md="4">
        <v-card class="record-panel" variant="outlined">
          <v-card-text class="pb-2">
            <v-text-field
              v-model="search"
              label="Search destinations"
              prepend-inner-icon="mdi-magnify"
              clearable
              density="compact"
              hide-details
            />
            <p class="text-caption mt-2 mb-0">{{ filteredDestinations.length }} destinations</p>
          </v-card-text>
          <v-list v-if="filteredDestinations.length > 0" class="destination-list record-list" nav>
            <v-list-item
              v-for="destination in filteredDestinations"
              :key="destination.id"
              class="destination-list-item"
              :active="destination.id === selectedId"
              color="on-surface"
              rounded="lg"
              @click="selectDestination(destination.id)"
            >
              <template #prepend>
                <v-avatar color="primary" variant="tonal">
                  <v-icon icon="mdi-map-marker" />
                </v-avatar>
              </template>
              <v-list-item-title>{{ destination.name }}</v-list-item-title>
              <v-list-item-subtitle>{{ placeLabel(destination) }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
          <p v-else class="text-body-2 px-4 pb-4">No destinations match your search.</p>
        </v-card>
      </v-col>

      <v-col cols="12" md="8">
        <v-card ref="detailCard" class="record-panel destination-detail" variant="outlined">
          <template v-if="selectedDestination">
            <v-card-item :title="selectedDestination.name">
              <template #prepend>
                <v-avatar color="primary" variant="tonal">
                  <v-icon icon="mdi-map-marker" />
                </v-avatar>
              </template>
              <template #subtitle>
                <v-chip size="small" color="primary" variant="tonal" class="mr-2">
                  {{ selectedDestination.city }}
                </v-chip>
                <v-chip size="small" color="primary" variant="tonal">
                  {{ selectedDestination.state }}
                </v-chip>
              </template>
              <template v-if="canEdit || canDelete" #append>
                <v-btn
                  v-if="canEdit"
                  icon
                  variant="text"
                  type="button"
                  aria-label="Edit destination"
                  @click="openEdit"
                >
                  <v-icon icon="mdi-pencil" />
                </v-btn>
                <v-btn
                  v-if="canDelete"
                  icon
                  variant="text"
                  type="button"
                  aria-label="Delete destination"
                  @click="openDelete"
                >
                  <v-icon icon="mdi-delete" />
                </v-btn>
              </template>
            </v-card-item>

            <v-card-text>
              <v-row>
                <v-col cols="12" sm="6">
                  <v-sheet color="surface-variant" rounded="lg" class="pa-3">
                    <div class="text-caption text-medium-emphasis">Street</div>
                    <div class="text-h6">{{ streetLabel(selectedDestination) }}</div>
                  </v-sheet>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-sheet color="surface-variant" rounded="lg" class="pa-3">
                    <div class="text-caption text-medium-emphasis">City</div>
                    <div class="text-h6">{{ placeLabel(selectedDestination) }}</div>
                    <div class="text-caption">{{ selectedDestination.zip }}</div>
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
          <v-card-text v-else>Select a destination to see its address.</v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="destinationDialog" max-width="720">
      <v-card>
        <v-card-title>{{ dialogTitle }}</v-card-title>
        <v-card-text>
          <v-form @submit.prevent="saveDestination">
            <v-row>
              <v-col v-for="[key, label] in FIELDS" :key="key" cols="12" sm="6">
                <v-text-field
                  v-model="form[key]"
                  :label="label"
                  :error-messages="destinationErrors[key]"
                />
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
            @click="destinationDialog = false"
          >
            Close
          </v-btn>
          <v-btn
            class="oc-cta record-dialog-actions__btn"
            color="primary"
            variant="flat"
            :slim="false"
            type="button"
            @click="saveDestination"
          >
            {{ submitLabel }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="deleteDialog" max-width="480">
      <v-card>
        <v-card-title>Delete this destination?</v-card-title>
        <v-card-text v-if="deletingDestination">
          This removes {{ deletingDestination.name }} from the destination list.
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
