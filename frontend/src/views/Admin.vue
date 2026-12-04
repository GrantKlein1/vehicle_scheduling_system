<script setup>
import { onMounted, ref } from "vue";
import { getAdminSchedule } from "../services/adminServices.js";

const schedules = ref([]);
const loading = ref(false);
const errorMessage = ref("");

async function loadSchedule() {
  loading.value = true;
  errorMessage.value = "";
  try {
    const data = await getAdminSchedule();
    schedules.value = Array.isArray(data?.schedules) ? data.schedules : [];
  } catch (err) {
    errorMessage.value =
      err?.response?.data?.message || "Failed to load admin schedule.";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadSchedule();
});
</script>

<template>
  <v-container class="py-6">
    <h1 class="mb-4">Admin Page / Management</h1>

    <v-alert v-if="errorMessage" type="error" class="mb-4">
      {{ errorMessage }}
    </v-alert>

    <v-progress-circular v-if="loading" indeterminate color="primary" />

    <v-card v-else variant="outlined">
      <v-card-text>
        <div v-if="schedules.length === 0">No schedule records found.</div>
        <v-list v-else>
          <v-list-item
            v-for="item in schedules"
            :key="item.vehicleId ?? item.id"
          >
            <v-list-item-title>
              Vehicle #{{ item.vehicleId ?? item.id }}
            </v-list-item-title>
            <v-list-item-subtitle>
              Mileage logs: {{ item.mileageLogs?.length ?? 0 }} | Service logs:
              {{ item.serviceLogs?.length ?? 0 }}
            </v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
  </v-container>
</template>