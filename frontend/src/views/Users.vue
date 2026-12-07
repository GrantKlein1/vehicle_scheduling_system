<script setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { formatRoleLabel, homeRouteForUser } from "../config/roles.js";
import { currentUser, setCurrentUser } from "../config/session.js";
import { listAreas } from "../services/areaServices.js";
import { listUsers, updateUser } from "../services/userServices.js";

const router = useRouter();

const ROLE_OPTIONS = [
  { title: "Requestor", value: "requestor" },
  { title: "System Admin", value: "system_admin" },
  { title: "Area Admin", value: "area_admin" },
  { title: "Maintenance", value: "maintenance" },
];

const ROLE_TITLES = {
  requestor: "Requestor",
  system_admin: "System Admin",
  admin: "System Admin",
  area_admin: "Area Admin",
  maintenance: "Maintenance",
};

const users = ref([]);
const areas = ref([]);
const loaded = ref(false);
const loadError = ref("");
const selectedId = ref(null);
const search = ref("");
const snackbar = ref({ show: false, text: "", color: "success" });

const editDialog = ref(false);
const editingId = ref(null);
const form = ref(emptyForm());
const formErrors = ref({});

const filteredUsers = computed(() => {
  const query = String(search.value ?? "").trim().toLowerCase();
  if (!query) {
    return users.value;
  }
  return users.value.filter((user) => {
    const haystack = [userName(user), user.email, roleTitle(user), user.areaName, formatRoleLabel(user)]
      .filter((value) => value)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
});

const selectedUser = computed(
  () => users.value.find((user) => user.id === selectedId.value) ?? null
);

const areaItems = computed(() =>
  areas.value.map((area) => ({
    title: area.name,
    value: area.id,
  }))
);

function emptyForm() {
  return {
    role: "requestor",
    areaId: null,
  };
}

function userName(user) {
  return `${user.fName} ${user.lName}`.trim();
}

function roleTitle(user) {
  return ROLE_TITLES[user?.role] ?? user?.role ?? "";
}

function notify(text, isError = false) {
  snackbar.value = {
    show: true,
    text,
    color: isError ? "error" : "success",
  };
}

function apiMessage(error) {
  return error?.response?.data?.message || "Failed to update user.";
}

async function loadUsers() {
  loaded.value = false;
  loadError.value = "";
  try {
    const response = await listUsers();
    users.value = response.data ?? [];
    if (users.value.length > 0 && !users.value.some((user) => user.id === selectedId.value)) {
      selectedId.value = users.value[0].id;
    }
    if (users.value.length === 0) {
      selectedId.value = null;
    }
  } catch (error) {
    loadError.value = error?.response?.data?.message || "Failed to load users.";
    users.value = [];
  } finally {
    loaded.value = true;
  }
}

async function loadAreas() {
  try {
    const response = await listAreas();
    areas.value = response.data ?? [];
  } catch {
    areas.value = [];
  }
}

function selectUser(userId) {
  selectedId.value = userId;
}

function openEdit() {
  if (!selectedUser.value) {
    return;
  }
  editingId.value = selectedUser.value.id;
  form.value = {
    role: selectedUser.value.role === "admin" ? "system_admin" : selectedUser.value.role,
    areaId: selectedUser.value.areaId ?? null,
  };
  formErrors.value = {};
  editDialog.value = true;
}

function validateForm() {
  const errors = {};
  if (!ROLE_OPTIONS.some((option) => option.value === form.value.role)) {
    errors.role = "Role must be requestor, system admin, area admin, or maintenance.";
  }
  if (form.value.role === "area_admin" && !form.value.areaId) {
    errors.areaId = "An area admin must be assigned to an area.";
  }
  formErrors.value = errors;
  return Object.keys(errors).length === 0;
}

function isSignedInUser(user) {
  const sessionId = currentUser.value?.userId ?? currentUser.value?.id;
  return sessionId != null && Number(sessionId) === Number(user.id);
}

async function saveUser() {
  if (!validateForm()) {
    return;
  }

  const payload = {
    role: form.value.role,
    areaId: form.value.role === "area_admin" ? form.value.areaId : null,
  };

  try {
    const response = await updateUser(editingId.value, payload);
    const saved = response.data?.user;
    editDialog.value = false;

    if (saved && isSignedInUser(saved) && currentUser.value) {
      setCurrentUser({
        ...currentUser.value,
        role: saved.role,
        areaId: saved.areaId,
        areaName: saved.areaName,
      });
      if (saved.role !== "system_admin" && saved.role !== "admin") {
        await router.push(homeRouteForUser(currentUser.value));
        return;
      }
    }

    await loadUsers();
    if (saved?.id) {
      selectedId.value = saved.id;
    }
    notify("User was updated successfully.");
  } catch (error) {
    notify(apiMessage(error), true);
  }
}

onMounted(async () => {
  await Promise.all([loadUsers(), loadAreas()]);
});
</script>

<template>
  <v-container class="py-8">
    <div class="d-flex align-center mb-4">
      <div>
        <h1 class="text-h4">Users</h1>
        <p class="text-body-2 mb-0">
          Change a person's role and area. Accounts are created when someone signs in with an OC Google account.
        </p>
      </div>
    </div>

    <v-alert v-if="loadError" type="error" class="mb-4">{{ loadError }}</v-alert>

    <v-card v-else-if="loaded && users.length === 0" class="record-panel" variant="outlined">
      <v-card-text class="text-center py-8">No users yet.</v-card-text>
    </v-card>

    <v-row v-else-if="users.length > 0">
      <v-col cols="12" md="4">
        <v-card class="record-panel" variant="outlined">
          <v-card-text class="pb-2">
            <v-text-field
              v-model="search"
              label="Search users"
              placeholder="Search users"
              prepend-inner-icon="mdi-magnify"
              clearable
              density="compact"
              hide-details
            />
            <p class="text-caption mt-2 mb-0">{{ filteredUsers.length }} users</p>
          </v-card-text>
          <v-list v-if="filteredUsers.length > 0" class="user-list record-list" nav>
            <v-list-item
              v-for="user in filteredUsers"
              :key="user.id"
              :active="user.id === selectedId"
              color="on-surface"
              rounded="lg"
              @click="selectUser(user.id)"
            >
              <template #prepend>
                <v-avatar color="primary" variant="tonal">
                  <v-icon icon="mdi-account" />
                </v-avatar>
              </template>
              <v-list-item-title>{{ userName(user) }}</v-list-item-title>
              <v-list-item-subtitle>{{ user.email }}</v-list-item-subtitle>
              <template #append>
                <v-chip size="small" color="primary" variant="tonal">
                  {{ roleTitle(user) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
          <p v-else class="text-body-2 px-4 pb-4">No users match your search.</p>
        </v-card>
      </v-col>

      <v-col cols="12" md="8">
        <v-card v-if="selectedUser" class="record-panel" variant="outlined">
          <v-card-item :title="userName(selectedUser)">
            <template #prepend>
              <v-avatar color="primary" variant="tonal">
                <v-icon icon="mdi-account" />
              </v-avatar>
            </template>
            <template #subtitle>{{ selectedUser.email }}</template>
            <template #append>
              <v-btn icon variant="text" type="button" aria-label="Edit user" @click="openEdit">
                <v-icon icon="mdi-pencil" />
              </v-btn>
            </template>
          </v-card-item>
          <v-card-text>
            <v-row>
              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis">Role</div>
                <div class="text-body-1">{{ formatRoleLabel(selectedUser) }}</div>
              </v-col>
              <v-col cols="12" sm="6">
                <div class="text-caption text-medium-emphasis">Area</div>
                <div class="text-body-1">{{ selectedUser.areaName || "None" }}</div>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>
        <v-card v-else class="record-panel" variant="outlined">
          <v-card-text>Select a user to see their role and area.</v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="editDialog" max-width="520">
      <v-card>
        <v-card-title>Edit user</v-card-title>
        <v-card-text>
          <v-select
            v-model="form.role"
            :items="ROLE_OPTIONS"
            item-title="title"
            item-value="value"
            label="Role"
            :error-messages="formErrors.role"
          />
          <v-select
            v-if="form.role === 'area_admin'"
            v-model="form.areaId"
            :items="areaItems"
            item-title="title"
            item-value="value"
            label="Area"
            :error-messages="formErrors.areaId"
          />
        </v-card-text>
        <v-card-actions class="record-dialog-actions">
          <v-spacer />
          <v-btn
            class="record-dialog-actions__btn"
            variant="outlined"
            color="primary"
            :slim="false"
            type="button"
            @click="editDialog = false"
          >
            Cancel
          </v-btn>
          <v-btn
            class="oc-cta record-dialog-actions__btn"
            color="primary"
            variant="flat"
            :slim="false"
            type="button"
            @click="saveUser"
          >
            Save
          </v-btn>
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
