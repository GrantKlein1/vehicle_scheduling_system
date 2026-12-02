<script setup>
import { computed, ref, watch } from "vue";
import VehicleIcon from "./VehicleIcon.vue";
import { vehicleStatusColor, vehicleStatusLabel, vehicleTitle } from "../../config/vehicleDisplay.js";
import { VEHICLE_CATEGORIES } from "../../config/vehicleCatalog.js";

const STATUS_FILTERS = ["available", "checked_out", "in_repair", "out_of_service"];

function yearRank(year) {
  const n = Number(year);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

function compareTieBreak(a, b) {
  const makeCmp = String(a.make ?? "").localeCompare(String(b.make ?? ""), undefined, {
    sensitivity: "base",
  });
  if (makeCmp !== 0) {
    return makeCmp;
  }
  const modelCmp = String(a.model ?? "").localeCompare(String(b.model ?? ""), undefined, {
    sensitivity: "base",
  });
  if (modelCmp !== 0) {
    return modelCmp;
  }
  return Number(a.id) - Number(b.id);
}

function isColorMissing(vehicle) {
  return vehicle.color == null || String(vehicle.color).trim() === "";
}

function isYearMissing(vehicle) {
  const n = Number(vehicle.year);
  return !Number.isFinite(n);
}

function compareWithTail(aTail, bTail, primaryCmp, direction) {
  if (aTail && bTail) {
    return 0;
  }
  if (aTail) {
    return 1;
  }
  if (bTail) {
    return -1;
  }
  const factor = direction === "desc" ? -1 : 1;
  return primaryCmp * factor;
}

function sortVehicles(list, key, direction) {
  if (!key) {
    return list;
  }
  return [...list].sort((a, b) => {
    let cmp = 0;
    switch (key) {
      case "color":
        cmp = compareWithTail(
          isColorMissing(a),
          isColorMissing(b),
          String(a.color).localeCompare(String(b.color), undefined, { sensitivity: "base" }),
          direction,
        );
        break;
      case "year":
        cmp = compareWithTail(
          isYearMissing(a),
          isYearMissing(b),
          yearRank(a.year) - yearRank(b.year),
          direction,
        );
        break;
      default:
        cmp = 0;
        break;
    }
    if (cmp !== 0) {
      return cmp;
    }
    return compareTieBreak(a, b);
  });
}

const props = defineProps({
  vehicles: { type: Array, required: true },
  selectedId: { type: [Number, String], default: null },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(["select"]);

const search = ref("");
const sortKey = ref(null);
const sortDirection = ref("asc");
const statusOpen = ref(false);
const typeOpen = ref(false);
const selectedStatuses = ref([]);
const selectedCategories = ref([]);

watch(sortKey, (key) => {
  if (!key) {
    return;
  }
  sortDirection.value = key === "year" ? "desc" : "asc";
});

watch(statusOpen, (open) => {
  if (!open) {
    selectedStatuses.value = [];
  }
});

watch(typeOpen, (open) => {
  if (!open) {
    selectedCategories.value = [];
  }
});

const searchFiltered = computed(() => {
  const query = String(search.value ?? "").trim().toLowerCase();
  if (!query) {
    return props.vehicles;
  }
  return props.vehicles.filter((vehicle) => {
    const haystack = [
      vehicle.year,
      vehicle.make,
      vehicle.model,
      vehicle.category,
      vehicle.licensePlateNumber,
      vehicle.areaAssigned,
      vehicle.color,
      vehicle.status,
      vehicleStatusLabel(vehicle.status),
    ]
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
});

const filtered = computed(() => {
  let list = searchFiltered.value;
  if (selectedStatuses.value.length > 0) {
    const chosen = new Set(selectedStatuses.value);
    list = list.filter((vehicle) => chosen.has(vehicle.status));
  }
  if (selectedCategories.value.length > 0) {
    const chosen = new Set(selectedCategories.value);
    list = list.filter((vehicle) => chosen.has(vehicle.category));
  }
  return sortVehicles(list, sortKey.value, sortDirection.value);
});

const hasActiveFilters = computed(() => {
  return (
    String(search.value ?? "").trim() !== "" ||
    statusOpen.value ||
    typeOpen.value ||
    selectedStatuses.value.length > 0 ||
    selectedCategories.value.length > 0
  );
});

function clearFilters() {
  search.value = "";
  selectedStatuses.value = [];
  selectedCategories.value = [];
  statusOpen.value = false;
  typeOpen.value = false;
}

function plateLabel(vehicle) {
  return vehicle.licensePlateNumber || "No plate";
}
</script>

<template>
  <v-card class="vehicle-panel" variant="outlined">
    <v-card-text class="pb-2">
      <v-text-field
        v-model="search"
        label="Search vehicles"
        prepend-inner-icon="mdi-magnify"
        clearable
        density="compact"
        hide-details
      />
      <div class="d-flex flex-wrap align-center ga-1 mt-2">
        <v-chip
          class="vehicle-filter-status"
          size="small"
          :variant="statusOpen ? 'flat' : 'outlined'"
          :color="statusOpen ? 'primary' : undefined"
          @click="statusOpen = !statusOpen"
        >
          Status
        </v-chip>
        <span class="text-caption">Sort</span>
        <v-chip-group v-model="sortKey" class="vehicle-sort" :mandatory="false">
          <v-chip filter size="small" value="color">Color</v-chip>
          <v-chip filter size="small" value="year">Year</v-chip>
        </v-chip-group>
        <v-chip
          class="vehicle-filter-type"
          size="small"
          :variant="typeOpen ? 'flat' : 'outlined'"
          :color="typeOpen ? 'primary' : undefined"
          @click="typeOpen = !typeOpen"
        >
          Type
        </v-chip>
        <v-btn
          v-if="sortKey"
          class="vehicle-sort-direction"
          icon
          size="x-small"
          variant="text"
          aria-label="Reverse sort order"
          @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'"
        >
          <v-icon :icon="sortDirection === 'asc' ? 'mdi-arrow-up' : 'mdi-arrow-down'" />
        </v-btn>
        <v-btn
          class="vehicle-clear-filters"
          size="small"
          variant="text"
          :disabled="!hasActiveFilters"
          @click="clearFilters"
        >
          Clear filters
        </v-btn>
      </div>
      <v-chip-group
        v-if="statusOpen"
        v-model="selectedStatuses"
        class="vehicle-status-filter"
        multiple
        column
      >
        <v-chip
          v-for="status in STATUS_FILTERS"
          :key="status"
          :value="status"
          filter
          size="small"
        >
          {{ vehicleStatusLabel(status) }}
        </v-chip>
      </v-chip-group>
      <v-chip-group
        v-if="typeOpen"
        v-model="selectedCategories"
        class="vehicle-type-filter"
        multiple
        column
      >
        <v-chip
          v-for="category in VEHICLE_CATEGORIES"
          :key="category"
          :value="category"
          filter
          size="small"
        >
          {{ category }}
        </v-chip>
      </v-chip-group>
      <p class="text-caption mt-2 mb-0">{{ filtered.length }} vehicles</p>
    </v-card-text>
    <v-progress-linear v-if="loading" indeterminate />
    <v-list class="vehicle-list" nav>
      <v-list-item
        v-for="vehicle in filtered"
        :key="vehicle.id"
        class="vehicle-list-item"
        :active="vehicle.id === selectedId"
        color="on-surface"
        rounded="lg"
        @click="emit('select', vehicle.id)"
      >
        <template #prepend>
          <VehicleIcon :category="vehicle.category" />
        </template>
        <v-list-item-title>{{ vehicleTitle(vehicle) }}</v-list-item-title>
        <v-list-item-subtitle>
          {{ plateLabel(vehicle) }} - {{ vehicle.areaAssigned }}
        </v-list-item-subtitle>
        <template #append>
          <v-chip
            class="vehicle-status"
            size="small"
            :color="vehicleStatusColor(vehicle.status)"
            variant="tonal"
            :aria-label="`Status: ${vehicleStatusLabel(vehicle.status)}`"
          >
            {{ vehicleStatusLabel(vehicle.status) }}
          </v-chip>
        </template>
      </v-list-item>
    </v-list>
    <p v-if="filtered.length === 0" class="text-body-2 px-4 pb-4">No vehicles match your search.</p>
  </v-card>
</template>

<style scoped>
.vehicle-panel {
  color: rgb(var(--v-theme-on-surface));
  border-color: rgb(var(--v-theme-outline));
}

.vehicle-status {
  flex-shrink: 0;
}

@media (min-width: 960px) {
  .vehicle-list {
    max-height: calc(100vh - 220px);
    overflow-y: auto;
  }
}
</style>
