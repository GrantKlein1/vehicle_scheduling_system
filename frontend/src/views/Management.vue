<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import MaintenanceTab from "../components/management/MaintenanceTab.vue";
import PendingReservationsTab from "../components/management/PendingReservationsTab.vue";
import WeeklyCalendarTab from "../components/management/WeeklyCalendarTab.vue";
import { isAnyAdmin, isAreaAdmin, isSystemAdmin } from "../config/roles.js";
import { currentUser } from "../config/session.js";
import { getMaintenanceOverview, getManagementSchedule } from "../services/adminServices.js";
import { getReservationOptions } from "../services/reservationServices.js";

const route = useRoute();
const router = useRouter();

const isAdmin = computed(() => isAnyAdmin(currentUser.value));
const systemAdmin = computed(() => isSystemAdmin(currentUser.value));
const areaAdmin = computed(() => isAreaAdmin(currentUser.value));

const allowedTabs = computed(() =>
  isAdmin.value ? ["pending", "calendar", "maintenance"] : ["maintenance"]
);

function resolveTab(rawTab) {
  const candidate = typeof rawTab === "string" ? rawTab : "";
  if (allowedTabs.value.includes(candidate)) {
    return candidate;
  }
  return isAdmin.value ? "pending" : "maintenance";
}

const activeTab = ref(resolveTab(route?.query?.tab));
const loadingSchedule = ref(false);
const loadingMaintenance = ref(false);
const errorMessage = ref("");

const pendingReservations = ref([]);
const calendarReservations = ref([]);
const optionVehicles = ref([]);
const optionAreas = ref([]);
const maintenanceVehicles = ref([]);

const snackbar = ref({
  show: false,
  text: "",
  color: "success",
});

function showSnackbar({ text, color = "success" }) {
  snackbar.value = { show: true, text, color };
}

const needsServicingCount = computed(
  () => maintenanceVehicles.value.filter((v) => v.needsServicing).length
);

const maintenanceBadgeColor = computed(() =>
  maintenanceVehicles.value.some((v) => v.status === "out_of_service") ? "error" : "warning"
);

watch(activeTab, (tab) => {
  const normalized = resolveTab(tab);
  if (normalized !== tab) {
    activeTab.value = normalized;
    return;
  }
  if (route?.query?.tab !== normalized) {
    router?.replace?.({ query: { ...route.query, tab: normalized } }).catch(() => {});
  }
});

watch(
  () => route?.query?.tab,
  (nextQueryTab) => {
    const resolved = resolveTab(nextQueryTab);
    if (resolved !== activeTab.value) {
      activeTab.value = resolved;
    }
  }
);

async function loadAdminData() {
  if (!isAdmin.value) return;
  loadingSchedule.value = true;
  try {
    const [scheduleData, optionsRes] = await Promise.all([
      getManagementSchedule(),
      getReservationOptions().catch(() => ({ data: { vehicles: [], areas: [] } })),
    ]);
    pendingReservations.value = Array.isArray(scheduleData?.pendingReservations)
      ? scheduleData.pendingReservations
      : [];
    calendarReservations.value = Array.isArray(scheduleData?.calendarReservations)
      ? scheduleData.calendarReservations
      : [];
    optionVehicles.value = optionsRes?.data?.vehicles || scheduleData?.vehicles || [];
    optionAreas.value = optionsRes?.data?.areas || [];
  } catch (err) {
    errorMessage.value =
      err?.response?.data?.message || "Failed to load management schedule.";
  } finally {
    loadingSchedule.value = false;
  }
}

async function loadMaintenanceData() {
  loadingMaintenance.value = true;
  try {
    const data = await getMaintenanceOverview();
    maintenanceVehicles.value = Array.isArray(data?.vehicles) ? data.vehicles : [];
  } catch (err) {
    errorMessage.value =
      err?.response?.data?.message || "Failed to load vehicle maintenance overview.";
  } finally {
    loadingMaintenance.value = false;
  }
}

async function refreshAll() {
  errorMessage.value = "";
  const tasks = [loadMaintenanceData()];
  if (isAdmin.value) {
    tasks.push(loadAdminData());
  }
  await Promise.all(tasks);
}

onMounted(() => {
  if (!isAdmin.value) {
    activeTab.value = "maintenance";
  }
  refreshAll();
});
</script>

<template>
  <v-container fluid class="pa-6">
    <div class="d-flex align-center justify-space-between mb-4 flex-wrap ga-4">
      <h1 class="text-h4 font-weight-bold">Management</h1>
      <v-btn
        variant="outlined"
        color="primary"
        size="small"
        class="oc-cta"
        prepend-icon="mdi-refresh"
        :loading="loadingSchedule || loadingMaintenance"
        @click="refreshAll"
      >
        Refresh
      </v-btn>
    </div>

    <v-alert v-if="errorMessage" type="error" class="mb-4">
      {{ errorMessage }}
    </v-alert>

    <v-tabs v-model="activeTab" color="primary" class="mb-5">
      <v-tab v-if="isAdmin" value="pending">
        Pending Approvals
        <v-chip
          v-if="pendingReservations.length > 0"
          size="x-small"
          color="warning"
          variant="flat"
          class="ml-2"
        >
          {{ pendingReservations.length }}
        </v-chip>
      </v-tab>
      <v-tab v-if="isAdmin" value="calendar">
        Weekly Calendar
      </v-tab>
      <v-tab value="maintenance">
        Maintenance
        <v-chip
          v-if="needsServicingCount > 0"
          size="x-small"
          :color="maintenanceBadgeColor"
          variant="tonal"
          class="ml-2"
        >
          {{ needsServicingCount }}
        </v-chip>
      </v-tab>
    </v-tabs>

    <v-window v-model="activeTab">
      <v-window-item v-if="isAdmin" value="pending">
        <PendingReservationsTab
          :reservations="pendingReservations"
          :calendar-reservations="calendarReservations"
          :vehicles="optionVehicles"
          :maintenance-vehicles="maintenanceVehicles"
          :areas="optionAreas"
          :loading="loadingSchedule"
          :is-system-admin="systemAdmin"
          @updated="loadAdminData"
          @notify="showSnackbar"
        />
      </v-window-item>

      <v-window-item v-if="isAdmin" value="calendar">
        <WeeklyCalendarTab
          :reservations="calendarReservations"
          :vehicles="optionVehicles"
          :maintenance-vehicles="maintenanceVehicles"
          :areas="optionAreas"
          :loading="loadingSchedule"
          :is-system-admin="systemAdmin"
          @updated="loadAdminData"
          @notify="showSnackbar"
        />
      </v-window-item>

      <v-window-item value="maintenance">
        <MaintenanceTab
          :vehicles="maintenanceVehicles"
          :loading="loadingMaintenance"
          :is-area-admin="areaAdmin"
          @updated="loadMaintenanceData"
          @notify="showSnackbar"
        />
      </v-window-item>
    </v-window>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" timeout="3500">
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>
