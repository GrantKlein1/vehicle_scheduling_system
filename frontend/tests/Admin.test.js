import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Admin from "../src/views/Admin.vue";
import { getAdminSchedule } from "../src/services/adminServices.js";
import { createTestRouter, mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/adminServices.js", () => ({
  getAdminSchedule: vi.fn(),
}));

describe("Feature 8 — Admin Page View", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Admin successfully accesses the admin page", async () => {
    getAdminSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [
        {
          vehicleId: 10,
          mileageLogs: [{ id: 1 }],
          serviceLogs: [],
        },
      ],
    });

    const router = await createTestRouter("/admin");
    const { wrapper } = await mountWithPlugins(Admin, { router });
    await flushPromises();

    expect(getAdminSchedule).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("Admin Page / Management");
    expect(wrapper.text()).toContain("Vehicle #10");
  });
});