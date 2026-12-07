import { apiClient } from "./services.js";

export function listUsers() {
  return apiClient.get("user/users");
}

export function listAssignableAreas() {
  return apiClient.get("user/areas");
}

export function updateUser(userId, payload) {
  return apiClient.put(`user/users/${userId}`, payload);
}

export function deleteUser(userId) {
  return apiClient.delete(`user/users/${userId}`);
}
