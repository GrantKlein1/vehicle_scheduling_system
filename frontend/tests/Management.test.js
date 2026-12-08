import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Management from "../src/views/Management.vue";
import { clearCurrentUser, setCurrentUser } from "../src/config/session.js";
import {
  getMaintenanceOverview,
  getManagementSchedule,
  updateServiceRequest,
} from "../src/services/adminServices.js";
import {
  approveReservation,
  denyReservation,
  getReservationOptions,
  updateReservationVehicles,
} from "../src/services/reservationServices.js";
import { logService, updateVehicleStatus } from "../src/services/vehicleServices.js";
import { createTestRouter, mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/adminServices.js", () => ({
  getManagementSchedule: vi.fn(),
  getAdminSchedule: vi.fn(),
  getMaintenanceOverview: vi.fn(),
  updateServiceRequest: vi.fn(),
}));

vi.mock("../src/services/reservationServices.js", () => ({
  approveReservation: vi.fn(),
  denyReservation: vi.fn(),
  getReservationOptions: vi.fn(),
  updateReservationVehicles: vi.fn(),
}));

vi.mock("../src/services/vehicleServices.js", () => ({
  logService: vi.fn(),
  updateVehicleStatus: vi.fn(),
}));

function setUser(role, extra = {}) {
  setCurrentUser({
    userId: 1,
    email: `${role}@eagles.oc.edu`,
    fName: "Test",
    lName: "User",
    role,
    areaId: null,
    areaName: null,
    token: "token",
    ...extra,
  });
}

function currentWeekIso(hourOffset = 10) {
  const d = new Date();
  d.setHours(hourOffset, 0, 0, 0);
  return d.toISOString();
}

describe("Feature 8 — Management Page View", () => {
  const mountedWrappers = [];

  async function mountManagement(router) {
    const result = await mountWithPlugins(Management, { router });
    mountedWrappers.push(result.wrapper);
    return result;
  }

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop().unmount();
    }
    document.body.innerHTML = "";
  });

  beforeEach(() => {
    vi.clearAllMocks();
    clearCurrentUser();
    getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          {
            id: 10,
            category: "Van",
            make: "Ford",
            model: "Transit",
            year: 2022,
            areaAssigned: "Athletics",
            status: "available",
          },
          {
            id: 11,
            category: "Truck",
            make: "Ford",
            model: "F-150",
            year: 2023,
            areaAssigned: "Maintenance",
            status: "available",
          },
        ],
        areas: [
          { id: 1, name: "Athletics" },
          { id: 2, name: "Maintenance" },
        ],
      },
    });
    approveReservation.mockResolvedValue({ data: { id: 1, status: "approved" } });
    denyReservation.mockResolvedValue({ data: { id: 1, status: "denied" } });
    updateReservationVehicles.mockResolvedValue({ data: { id: 1 } });
    updateServiceRequest.mockResolvedValue({ id: 5, status: "closed" });
    updateVehicleStatus.mockResolvedValue({ data: { id: 10, status: "available" } });
    logService.mockResolvedValue({ data: { id: 1 } });
  });

  it("System admin sees Pending Approvals ordered soonest to latest, Weekly Calendar, and Maintenance tabs", async () => {
    setUser("system_admin");
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [
        {
          id: 2,
          status: "pending",
          destinationName: "Later Destination",
          vehicleId: 11,
          vehicleName: "2023 Ford F-150",
          areaName: "Maintenance",
          start: "2026-12-20T10:00:00Z",
          end: "2026-12-20T14:00:00Z",
          passengers: 2,
          requestor: { fName: "Alex", lName: "Smith" },
        },
        {
          id: 1,
          status: "pending",
          destinationName: "Soonest Destination",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit, 2023 Ford F-150",
          vehicles: [
            { id: 10, name: "2022 Ford Transit" },
            { id: 11, name: "2023 Ford F-150" },
          ],
          driverName: "Smith, John",
          areaName: "Athletics",
          start: "2026-12-09T08:00:00Z",
          end: "2026-12-09T12:00:00Z",
          passengers: 5,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
      calendarReservations: [
        {
          id: 3,
          status: "approved",
          destinationName: "Weekly Event",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          areaName: "Athletics",
          start: currentWeekIso(9),
          end: currentWeekIso(13),
          passengers: 4,
          requestor: { fName: "Sam", lName: "Coach" },
        },
        {
          id: 4,
          status: "in_progress",
          destinationName: "Active Weekly Trip",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          areaName: "Athletics",
          start: currentWeekIso(14),
          end: currentWeekIso(16),
          passengers: 2,
          requestor: { fName: "Sam", lName: "Coach" },
        },
        {
          id: 5,
          status: "completed",
          destinationName: "Finished Weekly Trip",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          areaName: "Athletics",
          start: currentWeekIso(6),
          end: currentWeekIso(8),
          passengers: 2,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
    });
    getMaintenanceOverview.mockResolvedValue({
      vehicles: [
        {
          id: 10,
          category: "Van",
          make: "Ford",
          model: "Transit",
          year: 2022,
          areaAssigned: "Athletics",
          status: "in_repair",
          openServiceRequestCount: 1,
          needsServicing: true,
          serviceRequests: [
            {
              id: 5,
              reservationId: 3,
              vehicleId: 10,
              request: "Brake noise",
              details: "Squeaking when stopping.",
              status: "open",
              notes: "",
              createdAt: "2026-12-06T10:00:00Z",
              requestor: { fName: "Sam", lName: "Coach" },
            },
          ],
          serviceLogs: [],
          mileageLogs: [],
        },
      ],
    });

    const router = await createTestRouter("/management");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    expect(getManagementSchedule).toHaveBeenCalledTimes(1);
    expect(getMaintenanceOverview).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("Management");
    expect(wrapper.text()).not.toContain(
      "Review pending approvals, weekly vehicle schedule, and fleet maintenance"
    );
    expect(wrapper.text()).toContain("Pending Approvals");
    expect(wrapper.text()).toContain("Weekly Calendar");
    expect(wrapper.text()).toContain("Maintenance");

    const text = wrapper.text();
    expect(text.indexOf("Soonest Destination")).toBeLessThan(text.indexOf("Later Destination"));
    expect(text).toContain("Vehicles (2)");
    expect(text).toContain("2022 Ford Transit");
    expect(text).toContain("2023 Ford F-150");
    expect(text).toContain("John Smith");
    expect(text).not.toContain("Smith, John");
    expect(wrapper.findAll(".v-select").map((el) => el.text()).join(" ")).not.toContain("Category");
    expect(wrapper.findAll(".v-date-input").length).toBe(2);

    const approveBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Approve"));
    expect(approveBtn.element.parentElement.className).toContain("ga-3");
    await approveBtn.trigger("click");
    await flushPromises();
    expect(approveReservation).toHaveBeenCalledWith(1);

    const calendarTab = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Weekly Calendar"));
    await calendarTab.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Weekly Event");
    expect(wrapper.text()).toContain("Active Weekly Trip");
    expect(wrapper.text()).toContain("Finished Weekly Trip");
    expect(wrapper.text()).toContain("In Progress");
    expect(wrapper.text()).toContain("Completed");
    expect(wrapper.text()).toContain("Sun");
    expect(wrapper.text()).toContain("Sat");

    const prevWeekBtn = wrapper.find('button[aria-label="Previous week"]');
    const nextWeekBtn = wrapper.find('button[aria-label="Next week"]');
    expect(prevWeekBtn.classes()).toContain("text-primary");
    expect(nextWeekBtn.classes()).toContain("text-primary");
    expect(prevWeekBtn.element.parentElement.className).toContain("ga-3");

    const eventCards = wrapper.findAll(".calendar-event");
    expect(eventCards.length).toBe(3);
    const eventCard = eventCards.find((card) =>
      card.find(".calendar-event__destination").text() === "Weekly Event"
    );
    expect(eventCard).toBeTruthy();
    expect(eventCard.find(".v-chip").exists()).toBe(false);
    expect(eventCard.find(".calendar-event__time").text()).toMatch(/\d{1,2}:\d{2}\s[AP]M\s–\s\d{1,2}:\d{2}\s[AP]M/);
    expect(eventCard.find(".calendar-event__vehicle").text()).toBe("2022 Ford Transit");
    expect(eventCard.find(".calendar-event__destination").text()).toBe("Weekly Event");
    expect(eventCard.find(".calendar-event__meta").text()).toContain("Approved");
    expect(eventCard.find(".calendar-event__area").text()).toContain("Athletics");
  }, 20000);

  it("Area admin weekly calendar omits redundant area name on cards", async () => {
    setUser("area_admin", { areaId: 1, areaName: "Athletics" });
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [],
      calendarReservations: [
        {
          id: 9,
          status: "pending",
          destinationName: "Regional Tournament",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          areaName: "Athletics",
          start: currentWeekIso(8),
          end: currentWeekIso(17),
          passengers: 6,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
    });
    getMaintenanceOverview.mockResolvedValue({ vehicles: [] });

    const router = await createTestRouter("/management");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    const calendarTab = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Weekly Calendar"));
    await calendarTab.trigger("click");
    await flushPromises();

    const eventCard = wrapper.find(".calendar-event");
    expect(eventCard.exists()).toBe(true);
    expect(eventCard.find(".calendar-event__time").text()).toMatch(/\d{1,2}:\d{2}\s[AP]M\s–\s\d{1,2}:\d{2}\s[AP]M/);
    expect(eventCard.find(".calendar-event__meta").text()).toContain("Pending");
    expect(eventCard.find(".calendar-event__area").exists()).toBe(false);
  });

  it("Maintenance user only sees Maintenance tab and can add notes and close service requests", async () => {
    setUser("maintenance");
    getMaintenanceOverview.mockResolvedValue({
      vehicles: [
        {
          id: 10,
          category: "Van",
          make: "Ford",
          model: "Transit",
          year: 2022,
          areaAssigned: "Athletics",
          status: "in_repair",
          openServiceRequestCount: 1,
          needsServicing: true,
          serviceRequests: [
            {
              id: 5,
              reservationId: 3,
              vehicleId: 10,
              request: "Check engine light on",
              details: "Steady amber light.",
              status: "open",
              notes: "Inspecting OBD codes",
              createdAt: "2026-12-06T10:00:00Z",
              requestor: { fName: "Sam", lName: "Coach" },
            },
          ],
          serviceLogs: [],
          mileageLogs: [],
        },
      ],
    });

    const router = await createTestRouter("/management");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    expect(getManagementSchedule).not.toHaveBeenCalled();
    expect(getMaintenanceOverview).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).not.toContain("Pending Approvals");
    expect(wrapper.text()).not.toContain("Weekly Calendar");
    expect(wrapper.text()).toContain("2022 Ford Transit");
    expect(wrapper.text()).toContain("Check engine light on");

    const notesField = wrapper.find("textarea");
    await notesField.setValue("Replaced spark plugs and cleared codes");
    await flushPromises();

    const saveNotesBtn = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Save Notes"));
    expect(saveNotesBtn.attributes("disabled")).toBeUndefined();
    await saveNotesBtn.trigger("click");
    await flushPromises();
    expect(updateServiceRequest).toHaveBeenCalledWith(5, {
      notes: "Replaced spark plugs and cleared codes",
    });

    const maintenanceTab = wrapper.findComponent({ name: "MaintenanceTab" });
    const statusSelect = maintenanceTab.findAllComponents({ name: "VSelect" }).find(
      (sel) => sel.props("label") === "Vehicle status"
    );
    await statusSelect.setValue("available");
    await flushPromises();

    const updateStatusBtn = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Update Status"));
    await updateStatusBtn.trigger("click");
    await flushPromises();
    expect(updateVehicleStatus).toHaveBeenCalledWith(10, "available");
  });

  it("Prompts to update vehicle status after logging a service on a vehicle needing servicing", async () => {
    setUser("maintenance");
    getMaintenanceOverview.mockResolvedValue({
      vehicles: [
        {
          id: 10,
          category: "Van",
          make: "Ford",
          model: "Transit",
          year: 2022,
          areaAssigned: "Athletics",
          status: "in_repair",
          openServiceRequestCount: 1,
          needsServicing: true,
          serviceRequests: [
            {
              id: 5,
              reservationId: 3,
              vehicleId: 10,
              request: "Brake noise",
              details: "Squeaking when stopping.",
              status: "open",
              notes: "",
              createdAt: "2026-12-06T10:00:00Z",
              requestor: { fName: "Sam", lName: "Coach" },
            },
          ],
          serviceLogs: [],
          mileageLogs: [{ id: 1, vehicleId: 10, entryDate: "2026-12-01", currentMileage: 42150 }],
        },
      ],
    });

    const router = await createTestRouter("/management");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    expect(wrapper.text()).toContain("42,150 mi");
    expect(wrapper.text()).toContain("Needs Servicing (1)");

    const serviceCombo = wrapper.findComponent({ name: "VCombobox" });
    await serviceCombo.setValue("Brake service");
    await flushPromises();

    const logBtn = wrapper
      .findAll("button")
      .find((btn) => btn.text().trim() === "Log Service");
    await logBtn.trigger("click");
    await flushPromises();

    expect(logService).toHaveBeenCalledWith(10, {
      entryDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      servicePerformed: "Brake service",
      comments: null,
    });

    expect(document.body.textContent).toContain("Service Logged");
    expect(document.body.textContent).toContain("Close resolved service requests?");

    const markAvailableBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent.includes("Mark Available")
    );
    expect(markAvailableBtn).toBeTruthy();
    markAvailableBtn.click();
    await flushPromises();

    expect(updateVehicleStatus).toHaveBeenCalledWith(10, "available");
  });

  it("Does not interrupt with status popup when logging routine service on an available vehicle", async () => {
    setUser("maintenance");
    getMaintenanceOverview.mockResolvedValue({
      vehicles: [
        {
          id: 11,
          category: "Truck",
          make: "Ford",
          model: "F-150",
          year: 2023,
          areaAssigned: "Maintenance",
          status: "available",
          openServiceRequestCount: 0,
          needsServicing: false,
          serviceRequests: [],
          serviceLogs: [],
          mileageLogs: [],
        },
      ],
    });

    const router = await createTestRouter("/management");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    const allChip = wrapper.findAll(".v-chip").find((c) => c.text().includes("All Vehicles"));
    await allChip.trigger("click");
    await flushPromises();

    const serviceCombo = wrapper.findComponent({ name: "VCombobox" });
    await serviceCombo.setValue("Oil change");
    await flushPromises();

    const logBtn = wrapper
      .findAll("button")
      .find((btn) => btn.text().trim() === "Log Service");
    await logBtn.trigger("click");
    await flushPromises();

    expect(logService).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("Close resolved service requests?");
    expect(updateVehicleStatus).not.toHaveBeenCalled();
  });

  it("Flags in-repair vehicles on Pending Approvals, supports ?tab= query, and refreshes data", async () => {
    setUser("system_admin");
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [
        {
          id: 1,
          status: "pending",
          destinationName: "Away Game",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          areaName: "Athletics",
          start: "2026-12-09T08:00:00Z",
          end: "2026-12-09T12:00:00Z",
          passengers: 8,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
      calendarReservations: [],
    });
    getMaintenanceOverview.mockResolvedValue({
      vehicles: [
        {
          id: 10,
          category: "Van",
          make: "Ford",
          model: "Transit",
          year: 2022,
          areaAssigned: "Athletics",
          status: "in_repair",
          openServiceRequestCount: 2,
          needsServicing: true,
          serviceRequests: [
            {
              id: 5,
              reservationId: 1,
              vehicleId: 10,
              request: "Brake noise",
              status: "open",
              notes: "",
              createdAt: "2026-12-06T10:00:00Z",
            },
            {
              id: 6,
              reservationId: 1,
              vehicleId: 10,
              request: "Wiper blades",
              status: "open",
              notes: "",
              createdAt: "2026-12-06T11:00:00Z",
            },
          ],
          serviceLogs: [],
          mileageLogs: [],
        },
      ],
    });

    const router = await createTestRouter("/management?tab=pending");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    expect(wrapper.text()).toContain("2022 Ford Transit · In Repair");
    expect(wrapper.text()).toContain("consider reassigning before approving");

    const refreshBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Refresh"));
    await refreshBtn.trigger("click");
    await flushPromises();
    expect(getManagementSchedule).toHaveBeenCalledTimes(2);
    expect(getMaintenanceOverview).toHaveBeenCalledTimes(2);

    const maintTab = wrapper.findAll("button").find((btn) => btn.text().includes("Maintenance"));
    await maintTab.trigger("click");
    await vi.waitFor(() => {
      expect(router.currentRoute.value.query.tab).toBe("maintenance");
    });
    await flushPromises();

    const closeBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Close Request"));
    await closeBtn.trigger("click");
    await flushPromises();
    expect(document.body.textContent).toContain("1 other open service request remains on this vehicle.");
  });

  it("Shows reason and notes inside a detail dialog when clicking a pending reservation card", async () => {
    setUser("system_admin");
    getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          {
            id: 10,
            category: "Van",
            make: "Ford",
            model: "Transit",
            year: 2022,
            passengerCapacity: 12,
            areaAssigned: "Athletics",
            status: "available",
          },
        ],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [
        {
          id: 42,
          status: "pending",
          destinationName: "Regional Invitational",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          driverName: "Sam Driver",
          driverEmail: "sdriver@eagles.oc.edu",
          areaName: "Athletics",
          start: "2026-12-10T08:00:00Z",
          end: "2026-12-10T12:00:00Z",
          createdAt: "2026-12-07T15:00:00Z",
          passengers: 9,
          purpose: "Cross country conference meet travel",
          notes: "Need keys and fuel card before 7:30 AM.",
          requestor: { fName: "Sam", lName: "Coach", email: "scoach@eagles.oc.edu" },
        },
      ],
      calendarReservations: [],
    });
    getMaintenanceOverview.mockResolvedValue({ vehicles: [] });

    const router = await createTestRouter("/management?tab=pending");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    // Reason and notes are not dumped inline on the card itself
    expect(wrapper.text()).not.toContain("Cross country conference meet travel");
    expect(wrapper.text()).not.toContain("Need keys and fuel card before 7:30 AM.");
    expect(wrapper.text()).toContain("Reason included");
    expect(wrapper.text()).toContain("Notes included");
    expect(wrapper.text()).toContain("View full details");

    // Clicking an inline action button does not open the detail dialog
    const denyBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Deny"));
    await denyBtn.trigger("click");
    await flushPromises();
    expect(document.body.textContent).toContain("Deny Reservation #42");
    expect(document.body.textContent).not.toContain("Reason / Purpose");

    const cancelDenyBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent.trim() === "Cancel"
    );
    cancelDenyBtn.click();
    await flushPromises();

    // Clicking the card opens the full detail dialog with reason, notes, and extra details
    const pendingCard = wrapper.find(".pending-reservation-card");
    expect(pendingCard.exists()).toBe(true);
    await pendingCard.trigger("click");
    await flushPromises();

    const bodyText = document.body.textContent;
    expect(bodyText).toContain("Reason / Purpose");
    expect(bodyText).toContain("Cross country conference meet travel");
    expect(bodyText).toContain("Notes");
    expect(bodyText).toContain("Need keys and fuel card before 7:30 AM.");
    expect(bodyText).toContain("scoach@eagles.oc.edu");
    expect(bodyText).toContain("sdriver@eagles.oc.edu");
    expect(bodyText).toContain("12 total seats assigned");
    expect(bodyText).toContain("4 hrs");

    // Approving from inside the detail dialog works and closes the dialog
    const modalApproveBtn = Array.from(document.body.querySelectorAll(".v-dialog button")).find(
      (btn) => btn.textContent.includes("Approve")
    );
    expect(modalApproveBtn).toBeTruthy();
    modalApproveBtn.click();
    await flushPromises();
    expect(approveReservation).toHaveBeenCalledWith(42);

    wrapper.unmount();
  });

  it("Reassign dialogs omit in_repair, out_of_service, and overlapping-reservation vehicles", async () => {
    setUser("system_admin");
    getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          { id: 10, category: "Van", make: "Ford", model: "Transit", year: 2022, areaAssigned: "Athletics", status: "in_repair" },
          { id: 11, category: "Truck", make: "Ford", model: "F-150", year: 2023, areaAssigned: "Athletics", status: "out_of_service" },
          { id: 12, category: "Car", make: "Chevy", model: "Malibu", year: 2024, areaAssigned: "Athletics", status: "available" },
          { id: 13, category: "Van", make: "Honda", model: "Odyssey", year: 2024, areaAssigned: "Athletics", status: "available" },
        ],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });
    const sameWeekStart = currentWeekIso(8);
    const sameWeekEnd = currentWeekIso(12);
    const overlapStart = currentWeekIso(10);
    const overlapEnd = currentWeekIso(14);
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [
        {
          id: 1,
          status: "pending",
          destinationName: "Away Game",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          areaName: "Athletics",
          start: sameWeekStart,
          end: sameWeekEnd,
          passengers: 4,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
      calendarReservations: [
        {
          id: 1,
          status: "pending",
          destinationName: "Away Game",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          areaName: "Athletics",
          start: sameWeekStart,
          end: sameWeekEnd,
          passengers: 4,
          requestor: { fName: "Sam", lName: "Coach" },
        },
        {
          id: 2,
          status: "approved",
          destinationName: "Conflicting Trip",
          vehicleId: 12,
          vehicleName: "2024 Chevy Malibu",
          vehicles: [{ id: 12, name: "2024 Chevy Malibu" }],
          areaName: "Athletics",
          start: overlapStart,
          end: overlapEnd,
          passengers: 3,
          requestor: { fName: "Alex", lName: "Smith" },
        },
      ],
    });
    getMaintenanceOverview.mockResolvedValue({ vehicles: [] });

    const router = await createTestRouter("/management?tab=pending");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    const pendingTab = wrapper.findComponent({ name: "PendingReservationsTab" });
    const reassignBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Reassign Vehicles"));
    await reassignBtn.trigger("click");
    await flushPromises();

    expect(pendingTab.vm.reassignVehicleChoices.map((c) => c.id)).toEqual([13]);
    expect(pendingTab.vm.reassignVehicleChoices[0].title).toContain("2024 Honda Odyssey");
    expect(pendingTab.vm.reassignVehicleIds).toEqual([]);

    const calendarTab = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Weekly Calendar"));
    await calendarTab.trigger("click");
    await flushPromises();

    const weeklyComp = wrapper.findComponent({ name: "WeeklyCalendarTab" });
    const eventCard = wrapper.findAll(".calendar-event").find((card) =>
      card.find(".calendar-event__destination").text() === "Away Game"
    );
    await eventCard.trigger("click");
    await flushPromises();

    const calReassignBtn = Array.from(document.body.querySelectorAll(".v-dialog button")).find((btn) =>
      btn.textContent.trim() === "Reassign"
    );
    calReassignBtn.click();
    await flushPromises();

    expect(weeklyComp.vm.reassignVehicleChoices.map((c) => c.id)).toEqual([13]);
    expect(weeklyComp.vm.reassignVehicleIds).toEqual([]);

    wrapper.unmount();
  });

  it("Reassign dialogs omit in_repair, out_of_service, and overlapping-reservation vehicles", async () => {
    setUser("system_admin");
    getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          { id: 10, category: "Van", make: "Ford", model: "Transit", year: 2022, areaAssigned: "Athletics", status: "in_repair" },
          { id: 11, category: "Truck", make: "Ford", model: "F-150", year: 2023, areaAssigned: "Athletics", status: "out_of_service" },
          { id: 12, category: "Car", make: "Chevy", model: "Malibu", year: 2024, areaAssigned: "Athletics", status: "available" },
          { id: 13, category: "Van", make: "Honda", model: "Odyssey", year: 2024, areaAssigned: "Athletics", status: "available" },
        ],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });
    const sameWeekStart = currentWeekIso(8);
    const sameWeekEnd = currentWeekIso(12);
    const overlapStart = currentWeekIso(10);
    const overlapEnd = currentWeekIso(14);
    getManagementSchedule.mockResolvedValue({
      vehicles: [],
      schedules: [],
      pendingReservations: [
        {
          id: 1,
          status: "pending",
          destinationName: "Away Game",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          areaName: "Athletics",
          start: sameWeekStart,
          end: sameWeekEnd,
          passengers: 4,
          requestor: { fName: "Sam", lName: "Coach" },
        },
      ],
      calendarReservations: [
        {
          id: 1,
          status: "pending",
          destinationName: "Away Game",
          vehicleId: 10,
          vehicleName: "2022 Ford Transit",
          vehicles: [{ id: 10, name: "2022 Ford Transit" }],
          areaName: "Athletics",
          start: sameWeekStart,
          end: sameWeekEnd,
          passengers: 4,
          requestor: { fName: "Sam", lName: "Coach" },
        },
        {
          id: 2,
          status: "approved",
          destinationName: "Conflicting Trip",
          vehicleId: 12,
          vehicleName: "2024 Chevy Malibu",
          vehicles: [{ id: 12, name: "2024 Chevy Malibu" }],
          areaName: "Athletics",
          start: overlapStart,
          end: overlapEnd,
          passengers: 3,
          requestor: { fName: "Alex", lName: "Smith" },
        },
      ],
    });
    getMaintenanceOverview.mockResolvedValue({ vehicles: [] });

    const router = await createTestRouter("/management?tab=pending");
    const { wrapper } = await mountManagement(router);
    await flushPromises();

    const pendingTab = wrapper.findComponent({ name: "PendingReservationsTab" });
    const reassignBtn = wrapper.findAll("button").find((btn) => btn.text().includes("Reassign Vehicles"));
    await reassignBtn.trigger("click");
    await flushPromises();

    expect(pendingTab.vm.reassignVehicleChoices.map((c) => c.id)).toEqual([13]);
    expect(pendingTab.vm.reassignVehicleChoices[0].title).toContain("2024 Honda Odyssey");
    expect(pendingTab.vm.reassignVehicleIds).toEqual([]);

    const calendarTab = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("Weekly Calendar"));
    await calendarTab.trigger("click");
    await flushPromises();

    const weeklyComp = wrapper.findComponent({ name: "WeeklyCalendarTab" });
    const eventCard = wrapper.findAll(".calendar-event").find((card) =>
      card.find(".calendar-event__destination").text() === "Away Game"
    );
    await eventCard.trigger("click");
    await flushPromises();

    const calReassignBtn = Array.from(document.body.querySelectorAll(".v-dialog button")).find((btn) =>
      btn.textContent.trim() === "Reassign"
    );
    calReassignBtn.click();
    await flushPromises();

    expect(weeklyComp.vm.reassignVehicleChoices.map((c) => c.id)).toEqual([13]);
    expect(weeklyComp.vm.reassignVehicleIds).toEqual([]);

    wrapper.unmount();
  });
});
