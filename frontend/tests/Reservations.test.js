import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { vuetify } from "./testUtils.js";
import Reservations from "../src/views/Reservations.vue";
import * as reservationServices from "../src/services/reservationServices.js";
import * as destinationServices from "../src/services/destinationServices.js";
import * as driverServices from "../src/services/driverServices.js";
import { setCurrentUser, clearCurrentUser } from "../src/config/session.js";

vi.mock("../src/services/reservationServices.js", () => ({
  listReservations: vi.fn(),
  getReservationOptions: vi.fn(),
  getReservation: vi.fn(),
  createReservation: vi.fn(),
  approveReservation: vi.fn(),
  denyReservation: vi.fn(),
  cancelReservation: vi.fn(),
  updateReservationVehicles: vi.fn(),
  updateReservationDrivers: vi.fn(),
}));

vi.mock("../src/services/destinationServices.js", () => ({
  listDestinations: vi.fn(),
}));

vi.mock("../src/services/driverServices.js", () => ({
  listDrivers: vi.fn(),
}));

describe("Feature 6 — Reservation Management Frontend", () => {
  const sampleReservations = [
    {
      id: 1,
      requestorId: 10,
      status: "pending",
      vehicleId: 1,
      vehicleName: "2022 Ford Transit",
      destinationName: "Edmond High School",
      start: "2026-11-02T08:00:00.000Z",
      end: "2026-11-02T12:00:00.000Z",
      areaName: "Athletics",
      purpose: "Campus visit",
      driverName: "Sam Driver",
      driverEmail: "sdriver@eagles.oc.edu",
      passengers: 4,
      denialReason: null,
      notes: "Need keys early",
      createdAt: "2026-10-29T12:00:00.000Z",
    },
    {
      id: 2,
      requestorId: 10,
      status: "approved",
      vehicleId: 2,
      vehicleName: "2023 Chevy Malibu",
      destinationName: "Guthrie High School",
      start: "2026-11-03T09:00:00.000Z",
      end: "2026-11-03T15:00:00.000Z",
      areaName: "Support Central",
      purpose: "Recruiting",
      driverName: null,
      driverEmail: null,
      passengers: 2,
      denialReason: null,
      notes: null,
      createdAt: "2026-10-29T12:00:00.000Z",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = "";
    clearCurrentUser();
    setCurrentUser({
      userId: 1,
      email: "admin@eagles.oc.edu",
      fName: "System",
      lName: "Admin",
      role: "system_admin",
      token: "jwt-token",
    });

    reservationServices.listReservations.mockResolvedValue({ data: sampleReservations });
    reservationServices.getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [{ id: 1, make: "Ford", model: "Transit", year: 2022, areaAssigned: "Athletics", category: "Van" }],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });
    destinationServices.listDestinations.mockResolvedValue({
      data: [{ id: 1, name: "Edmond High School" }],
    });
    driverServices.listDrivers.mockResolvedValue({
      data: [{ id: 1, firstName: "Sam", lastName: "Driver" }],
    });
  });

  function mountView() {
    return mount(Reservations, {
      global: {
        plugins: [vuetify],
      },
      attachTo: document.body,
    });
  }

  it("Empty reservations display empty state", async () => {
    reservationServices.listReservations.mockResolvedValue({ data: [] });
    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.text()).toContain("No reservations yet.");
    expect(wrapper.text()).toContain("Add Reservation");
    expect(wrapper.text()).not.toContain("+ Request Vehicle");
  });

  it("Area admin list shows only reservations for their area", async () => {
    setCurrentUser({
      userId: 5,
      email: "area@eagles.oc.edu",
      fName: "Area",
      lName: "Admin",
      role: "area_admin",
      areaId: 1,
      areaName: "Athletics",
      token: "jwt-token",
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.text()).toContain("Edmond High School");
    expect(wrapper.text()).not.toContain("Guthrie High School");
  });

  it("Renders reservation items and filters by search text", async () => {
    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.text()).toContain("Edmond High School");
    expect(wrapper.text()).toContain("Guthrie High School");

    wrapper.vm.search = "Edmond";
    await wrapper.vm.$nextTick();

    expect(wrapper.text()).toContain("Edmond High School");
    expect(wrapper.text()).not.toContain("Guthrie High School");
  });

  it("Admin sees Approve, Deny, and Cancel actions for pending reservation", async () => {
    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.vm.canApproveOrDeny).toBe(true);
    expect(wrapper.vm.canCancel).toBe(true);
    expect(wrapper.text()).toContain("Approve");
    expect(wrapper.text()).toContain("Deny");
    expect(wrapper.text()).toContain("Cancel Reservation");
  });

  it("Approve calls approveReservation and reloads", async () => {
    reservationServices.approveReservation.mockResolvedValue({
      data: { ...sampleReservations[0], status: "approved" },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    await wrapper.vm.handleApprove();
    expect(reservationServices.approveReservation).toHaveBeenCalledWith(1);
  });

  it("Deny dialog validates reason and calls denyReservation", async () => {
    reservationServices.denyReservation.mockResolvedValue({
      data: { ...sampleReservations[0], status: "denied", denialReason: "Vehicle under repair" },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    wrapper.vm.openDenyDialog();
    expect(wrapper.vm.isDenyDialogOpen).toBe(true);

    // Empty reason should fail validation
    wrapper.vm.denialReason = "";
    await wrapper.vm.handleDeny();
    expect(wrapper.vm.denialReasonError).toBe("A denial reason is required.");
    expect(reservationServices.denyReservation).not.toHaveBeenCalled();

    // Valid reason calls service
    wrapper.vm.denialReason = "Vehicle under repair";
    await wrapper.vm.handleDeny();
    expect(reservationServices.denyReservation).toHaveBeenCalledWith(1, {
      reason: "Vehicle under repair",
    });
    expect(wrapper.vm.isDenyDialogOpen).toBe(false);
  });

  it("Cancel dialog calls cancelReservation", async () => {
    reservationServices.cancelReservation.mockResolvedValue({
      data: { ...sampleReservations[0], status: "cancelled" },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    wrapper.vm.openCancelDialog();
    expect(wrapper.vm.isCancelDialogOpen).toBe(true);

    await wrapper.vm.handleCancel();
    expect(reservationServices.cancelReservation).toHaveBeenCalledWith(1);
    expect(wrapper.vm.isCancelDialogOpen).toBe(false);
  });

  it("Submitting create form calls createReservation with payload", async () => {
    reservationServices.createReservation.mockResolvedValue({
      data: {
        id: 3,
        requestorId: 1,
        status: "pending",
        vehicleId: 1,
        vehicleName: "2022 Ford Transit",
        destinationName: "Guthrie High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
      },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    wrapper.vm.openCreateDialog();
    expect(wrapper.vm.isCreateDialogOpen).toBe(true);

    wrapper.vm.reservationForm.vehicleIds = [1];
    wrapper.vm.reservationForm.driverIds = [1];
    wrapper.vm.reservationForm.destinationName = "Guthrie High School";
    wrapper.vm.reservationForm.start = "2026-11-02 08:00";
    wrapper.vm.reservationForm.end = "2026-11-02 12:00";

    await wrapper.vm.handleCreateReservation();

    expect(reservationServices.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicleId: 1,
        vehicleIds: [1],
        destinationName: "Guthrie High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
      })
    );
    expect(wrapper.vm.isCreateDialogOpen).toBe(false);
  });

  it("Offers valid drivers and requires one driver for each vehicle", async () => {
    driverServices.listDrivers.mockResolvedValue({
      data: [
        { id: 1, firstName: "Sam", lastName: "Driver", status: "valid", email: "sdriver@eagles.oc.edu" },
        { id: 3, firstName: "Alex", lastName: "Rivera", status: "valid" },
        { id: 2, firstName: "Morgan", lastName: "Reed", status: "expired", email: "mreed@eagles.oc.edu" },
      ],
    });
    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.vm.driverChoices).toEqual([
      { id: 1, title: "Sam Driver" },
      { id: 3, title: "Alex Rivera" },
    ]);

    wrapper.vm.openCreateDialog();
    wrapper.vm.reservationForm.vehicleIds = [1, 2];
    wrapper.vm.reservationForm.driverIds = [1];
    wrapper.vm.reservationForm.destinationName = "Edmond High School";
    wrapper.vm.reservationForm.start = "2026-11-02 08:00";
    wrapper.vm.reservationForm.end = "2026-11-02 12:00";
    await wrapper.vm.handleCreateReservation();
    expect(reservationServices.createReservation).not.toHaveBeenCalled();
    expect(wrapper.vm.reservationFormErrors.driverIds).toBe(
      "Select at least 2 drivers, one for each vehicle."
    );

    wrapper.vm.reservationForm.driverIds = [1, 3];
    await wrapper.vm.handleCreateReservation();
    expect(reservationServices.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        driverIds: [1, 3],
        drivers: [
          { driverId: 1, driverName: "Sam Driver", driverEmail: "sdriver@eagles.oc.edu" },
          { driverId: 3, driverName: "Alex Rivera", driverEmail: null },
        ],
      })
    );
  });

  it("Create form sends every selected vehicle", async () => {
    reservationServices.getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          { id: 1, make: "Ford", model: "Transit", year: 2022, areaAssigned: "Athletics", category: "Van" },
          { id: 2, make: "Chevy", model: "Malibu", year: 2023, areaAssigned: "Athletics", category: "Car" },
        ],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });
    reservationServices.createReservation.mockResolvedValue({
      data: { id: 4, vehicleId: 1, vehicleIds: [1, 2] },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    wrapper.vm.openCreateDialog();
    wrapper.vm.reservationForm.vehicleIds = [1, 2];
    wrapper.vm.reservationForm.driverIds = [1, 2];
    wrapper.vm.reservationForm.destinationName = "Edmond High School";
    wrapper.vm.reservationForm.start = "2026-11-02 08:00";
    wrapper.vm.reservationForm.end = "2026-11-02 12:00";
    await wrapper.vm.handleCreateReservation();

    expect(reservationServices.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicleIds: [1, 2],
        vehicleId: 1,
      })
    );
  });

  it("System admin can replace vehicles on a pending reservation", async () => {
    reservationServices.updateReservationVehicles.mockResolvedValue({
      data: { ...sampleReservations[0], vehicleId: 2, vehicleName: "2023 Chevy Malibu" },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.vm.canChangeVehicles).toBe(true);
    expect(wrapper.text()).toContain("Save vehicles");

    wrapper.vm.vehicleEditIds = [2];
    await wrapper.vm.saveVehicles();
    expect(reservationServices.updateReservationVehicles).toHaveBeenCalledWith(1, {
      vehicleIds: [2],
    });
  });

  it("Create form shows the combined rider limit for the selected vehicles", async () => {
    reservationServices.getReservationOptions.mockResolvedValue({
      data: {
        vehicles: [
          { id: 1, make: "Ford", model: "Transit", year: 2022, areaAssigned: "Athletics", category: "Van", passengerCapacity: 12 },
          { id: 2, make: "Chevy", model: "Malibu", year: 2023, areaAssigned: "Athletics", category: "Car", passengerCapacity: 5 },
        ],
        areas: [{ id: 1, name: "Athletics" }],
      },
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    wrapper.vm.openCreateDialog();
    wrapper.vm.reservationForm.vehicleIds = [1, 2];
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.maximumRiders).toBe(17);
    expect(wrapper.vm.maximumRidersLabel).toBe("Maximum riders: 17 people");
    expect(document.body.textContent).toContain("Maximum riders: 17 people");

    wrapper.vm.reservationForm.passengers = 18;
    wrapper.vm.reservationForm.destinationName = "Edmond High School";
    wrapper.vm.reservationForm.start = "2026-11-02 08:00";
    wrapper.vm.reservationForm.end = "2026-11-02 12:00";
    await wrapper.vm.handleCreateReservation();
    expect(reservationServices.createReservation).not.toHaveBeenCalled();
    expect(wrapper.vm.reservationFormErrors.passengers).toBe(
      "Only 17 people can ride in the selected vehicles."
    );
  });

  it("Requestor cannot change vehicles on a reservation", async () => {
    setCurrentUser({
      userId: 10,
      email: "jane@eagles.oc.edu",
      fName: "Jane",
      lName: "Doe",
      role: "requestor",
      token: "jwt-token",
    });

    const wrapper = mountView();
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(wrapper.vm.canChangeVehicles).toBe(false);
    expect(wrapper.text()).not.toContain("Save vehicles");
  });
});

