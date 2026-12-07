import { apiClient } from "./services.js";

export async function getManagementSchedule() {
  const response = await apiClient.get("management/schedule");
  return response.data;
}

export const getAdminSchedule = getManagementSchedule;

export async function getMaintenanceOverview() {
  const response = await apiClient.get("management/maintenance");
  return response.data;
}

export async function updateServiceRequest(id, payload) {
  const response = await apiClient.patch(`management/service-requests/${id}`, payload);
  return response.data;
}
