import { apiClient } from "./services.js";

export function listReservations() {
  return apiClient.get("reservations");
}

export function getReservationOptions() {
  return apiClient.get("reservations/options");
}

export function getReservation(id) {
  return apiClient.get(`reservations/${id}`);
}

export function createReservation(payload) {
  return apiClient.post("reservations", payload);
}

export function approveReservation(id) {
  return apiClient.post(`reservations/${id}/approve`);
}

export function denyReservation(id, payload) {
  return apiClient.post(`reservations/${id}/deny`, payload);
}

export function cancelReservation(id) {
  return apiClient.post(`reservations/${id}/cancel`);
}

export function updateReservationVehicles(id, payload) {
  return apiClient.put(`reservations/${id}/vehicles`, payload);
}

export function createServiceRequest(id, payload) {
  return apiClient.post(`reservations/${id}/service-requests`, payload);
}

