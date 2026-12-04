import schedulingClient from "./services.js";

export async function getAdminSchedule() {
  const response = await schedulingClient.get("admin/schedule");
  return response.data;
}