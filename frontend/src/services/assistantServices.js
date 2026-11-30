import { apiClient } from "./services.js";

export function chat(messages) {
  return apiClient.post("assistant/chat", { messages });
}

export function planTrip(trip) {
  return apiClient.post("assistant/trip", trip);
}

export function deskBrief() {
  return apiClient.post("assistant/brief");
}
