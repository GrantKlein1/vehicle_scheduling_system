/**
 * Feature 2 — Vehicle Management
 * Spec: features/feature-2-vehicle-management.md
 */
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import Vehicles from "../src/views/Vehicles.vue";
import { clearCurrentUser, setCurrentUser } from "../src/config/session.js";
import router from "../src/router.js";
import {
  createVehicle,
  deleteVehicle,
  getVehicle,
  listVehicles,
  logMileage,
  logService,
  updateServiceComment,
  updateVehicle,
} from "../src/services/vehicleServices.js";
import { createTestRouter, mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/vehicleServices.js", () => ({
  listVehicles: vi.fn(),
  getVehicle: vi.fn(),
  createVehicle: vi.fn(),
  updateVehicle: vi.fn(),
  deleteVehicle: vi.fn(),
  logMileage: vi.fn(),
  logService: vi.fn(),
  updateServiceComment: vi.fn(),
}));

vi.mock("../src/services/adminServices.js", () => ({
  getMaintenanceOverview: vi.fn().mockResolvedValue({ vehicles: [] }),
  getManagementSchedule: vi.fn().mockResolvedValue({
    vehicles: [],
    pendingReservations: [],
    calendarReservations: [],
  }),
  updateServiceRequest: vi.fn(),
  updateVehicleStatus: vi.fn(),
}));

vi.mock("../src/services/reservationServices.js", () => ({
  getReservationOptions: vi.fn().mockResolvedValue({ data: { vehicles: [], areas: [] } }),
}));

const ford = {
  id: 4,
  category: "Truck",
  make: "Ford",
  model: "F-150",
  year: 2022,
  vin: "1FTFW1E50NFA00001",
  purchasedDate: "2022-06-01",
  color: "White",
  passengerCapacity: 5,
  licensePlateNumber: "OC1001",
  licensePlateExpirationMonth: 6,
  areaAssigned: "Athletics",
  createdAt: "2026-10-15T12:00:00.000Z",
  updatedAt: "2026-10-15T12:00:00.000Z",
};

const malibu = {
  ...ford,
  id: 2,
  category: "Car",
  make: "Chevrolet",
  model: "Malibu",
  vin: "1G1ZD5ST5NF000001",
  licensePlateNumber: "OC4004",
  color: "Black",
};

let catalog = [];
const wrappers = [];

function userWithRole(role, extra = {}) {
  return {
    userId: 1,
    email: `${role}@eagles.oc.edu`,
    fName: "Ada",
    lName: "Min",
    role,
    token: "session-token",
    ...extra,
  };
}

function pageText() {
  return document.body.textContent.replace(/\s+/g, " ");
}

function labeled(wrapper, name, label) {
  return wrapper.findAllComponents({ name }).find((field) => field.props("label") === label);
}

async function setLabeled(wrapper, label, value) {
  const select = labeled(wrapper, "VSelect", label);
  if (select) {
    const items = select.vm.filteredItems ?? [];
    const item = items.find((entry) => entry.value === value || entry.title === String(value));
    if (!item) {
      throw new Error(`Missing option ${value} for ${label}`);
    }
    select.vm.select(item);
    await flushPromises();
    return;
  }

  const field =
    labeled(wrapper, "VCombobox", label) ??
    labeled(wrapper, "VTextField", label) ??
    labeled(wrapper, "VTextarea", label);
  if (!field) {
    throw new Error(`Missing field ${label}`);
  }
  const input = field.find("input");
  const target = input.exists() ? input : field.find("textarea");
  await target.setValue(String(value));
  await flushPromises();
}

async function setDialogLabeled(wrapper, label, value) {
  const dialog = document.querySelector('[role="dialog"]');
  const field = wrapper
    .findAllComponents({ name: "VTextarea" })
    .find((item) => item.props("label") === label && dialog?.contains(item.element));
  if (!field) {
    throw new Error(`Missing dialog field ${label}`);
  }
  await field.find("textarea").setValue(String(value));
  await flushPromises();
}

async function clickControl(label) {
  const control = [...document.querySelectorAll("button, a")].find(
    (node) => node.textContent.trim() === label || node.getAttribute("aria-label") === label
  );
  if (!control) {
    throw new Error(`Missing control ${label}`);
  }
  const href = control.getAttribute("href");
  control.click();
  await flushPromises();
  if (href && href.startsWith("/")) {
    const path = href.split("?")[0];
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe(path);
    });
  }
}

async function clickDialogButton(label) {
  const dialog = document.querySelector('[role="dialog"]');
  const button = [...dialog.querySelectorAll("button")].find((node) => node.textContent.trim() === label);
  if (!button) {
    throw new Error(`Missing dialog button ${label}`);
  }
  button.click();
  await flushPromises();
}

async function mountVehicles() {
  const memoryRouter = await createTestRouter("/vehicle");
  const mounted = await mountWithPlugins(Vehicles, {
    router: memoryRouter,
    attachTo: document.body,
  });
  wrappers.push(mounted.wrapper);
  await flushPromises();
  return mounted;
}

async function mountAppHome(role, extra = {}) {
  setCurrentUser(userWithRole(role, extra));
  await router.push({ name: "home" });
  await router.isReady();
  const mounted = await mountWithPlugins(App, {
    router,
    attachTo: document.body,
  });
  wrappers.push(mounted.wrapper);
  await flushPromises();
  return mounted;
}

describe("Feature 2 — Vehicle Management", () => {
  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop().unmount();
    }
    document.body.innerHTML = "";
  });

  beforeEach(async () => {
    localStorage.clear();
    clearCurrentUser();
    catalog = [];
    listVehicles.mockReset();
    listVehicles.mockImplementation(async () => ({ data: [...catalog] }));
    getVehicle.mockReset();
    getVehicle.mockImplementation(async (id) => ({
      data: {
        ...catalog.find((vehicle) => vehicle.id === id),
        mileageLogs: [],
        serviceLogs: [],
      },
    }));
    createVehicle.mockReset();
    updateVehicle.mockReset();
    deleteVehicle.mockReset();
    logMileage.mockReset();
    logService.mockReset();
    updateServiceComment.mockReset();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-2.1 — View Vehicle List Page", () => {
    it("Signed-in system admin navigates to the vehicle page", async () => {
      const { wrapper } = await mountAppHome("system_admin");

      await clickControl("Vehicle");

      expect(router.currentRoute.value.path).toBe("/vehicle");
      expect(wrapper.text()).toContain("Vehicles");
      expect(pageText()).toContain("Add Vehicle");
    });

    it("Signed-in maintenance user navigates to the vehicle page", async () => {
      const { wrapper } = await mountAppHome("maintenance");

      await clickControl("Vehicle");

      expect(router.currentRoute.value.path).toBe("/vehicle");
      expect(wrapper.text()).toContain("Vehicles");
      expect(pageText()).not.toContain("Add Vehicle");
    });

    it("Signed-in area admin navigates to the vehicle page", async () => {
      const { wrapper } = await mountAppHome("area_admin", { areaId: 5, areaName: "Athletics" });

      await clickControl("Vehicle");

      expect(router.currentRoute.value.path).toBe("/vehicle");
      expect(wrapper.text()).toContain("Vehicles");
      expect(pageText()).toContain("Add Vehicle");
    });
  });

  describe("US-2.2 — Create Vehicle", () => {
    it("Signed-in system admin creates a new vehicle", async () => {
      setCurrentUser(userWithRole("admin"));
      createVehicle.mockImplementation(async (body) => {
        const saved = {
          id: 1,
          ...body,
          createdAt: ford.createdAt,
          updatedAt: ford.updatedAt,
        };
        catalog = [saved];
        return { status: 201, data: saved };
      });
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Category", "Truck");
      await setLabeled(wrapper, "Make", "Ford");
      await setLabeled(wrapper, "Model", "F-150");
      await setLabeled(wrapper, "Year", "2022");
      await setLabeled(wrapper, "VIN", "1FTFW1E50NFA00001");
      await setLabeled(wrapper, "Purchased Date", "2022-06-01");
      await setLabeled(wrapper, "Color", "White");
      await setLabeled(wrapper, "Number of passengers", "5");
      await setLabeled(wrapper, "License Plate Number", "OC1001");
      await setLabeled(wrapper, "License Plate Expiration Month", 6);
      await setLabeled(wrapper, "Area Assigned", "Athletics");
      await clickDialogButton("Add Vehicle");

      expect(createVehicle).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "Truck",
          make: "Ford",
          model: "F-150",
        })
      );
      expect(createVehicle.mock.calls[0][0].userId).toBeUndefined();
      expect(pageText()).toContain("Ford F-150");
      expect(pageText()).toContain("Ford F-150 added successfully!");
    });

    it("Golf cart form omits VIN and license plate", async () => {
      setCurrentUser(userWithRole("admin"));
      createVehicle.mockImplementation(async (body) => {
        const saved = {
          id: 3,
          ...body,
          createdAt: ford.createdAt,
          updatedAt: ford.updatedAt,
        };
        catalog = [saved];
        return { status: 201, data: saved };
      });
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Category", "Truck");
      await setLabeled(wrapper, "VIN", "1FTFW1E50NFA00001");
      await setLabeled(wrapper, "License Plate Number", "OC1001");
      await setLabeled(wrapper, "License Plate Expiration Month", 6);
      await setLabeled(wrapper, "Category", "Golf Cart");

      expect(labeled(wrapper, "VTextField", "VIN")).toBeUndefined();
      expect(labeled(wrapper, "VTextField", "License Plate Number")).toBeUndefined();
      expect(labeled(wrapper, "VSelect", "License Plate Expiration Month")).toBeUndefined();

      await setLabeled(wrapper, "Make", "Club Car");
      await setLabeled(wrapper, "Model", "Onward");
      await setLabeled(wrapper, "Year", "2024");
      await setLabeled(wrapper, "Purchased Date", "2024-03-01");
      await setLabeled(wrapper, "Color", "Green");
      await setLabeled(wrapper, "Number of passengers", "4");
      await setLabeled(wrapper, "Area Assigned", "Athletics");
      await clickDialogButton("Add Vehicle");

      expect(createVehicle).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "Golf Cart",
          make: "Club Car",
          model: "Onward",
          vin: null,
          licensePlateNumber: null,
          licensePlateExpirationMonth: null,
        })
      );
      expect(pageText()).toContain("Club Car Onward added successfully!");
    });

    it("Invalid VIN shows the format message", async () => {
      setCurrentUser(userWithRole("admin"));
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Category", "Truck");
      await setLabeled(wrapper, "VIN", "1FTFW1E50NFA0000I");
      await clickDialogButton("Add Vehicle");

      expect(pageText()).toContain("VIN must be a valid 17-character VIN.");
      expect(createVehicle).not.toHaveBeenCalled();
    });

    it("Invalid license plate shows the format message", async () => {
      setCurrentUser(userWithRole("admin"));
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Category", "Truck");
      await setLabeled(wrapper, "License Plate Number", "OC-1001");
      await clickDialogButton("Add Vehicle");

      expect(pageText()).toContain("Use 2 to 8 letters or numbers. Spaces and symbols are not allowed.");
      expect(createVehicle).not.toHaveBeenCalled();
    });

    it("Future purchased date shows the date message", async () => {
      setCurrentUser(userWithRole("admin"));
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Purchased Date", "2099-01-01");
      await clickDialogButton("Add Vehicle");

      expect(pageText()).toContain("Date cannot be in the future.");
      expect(createVehicle).not.toHaveBeenCalled();
    });

    it("Empty required field shows Required field", async () => {
      setCurrentUser(userWithRole("admin"));
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await clickDialogButton("Add Vehicle");

      expect(pageText()).toContain("Required field");
      expect(createVehicle).not.toHaveBeenCalled();
    });

    it("Invalid year shows under the field when left", async () => {
      setCurrentUser(userWithRole("admin"));
      const { wrapper } = await mountVehicles();

      await clickControl("Add Vehicle");
      await setLabeled(wrapper, "Year", "1920");
      labeled(wrapper, "VTextField", "Year").vm.$emit("update:focused", false);
      await flushPromises();

      expect(pageText()).toContain("Year must be from 1950 through 2027.");
      expect(createVehicle).not.toHaveBeenCalled();
    });
  });

  describe("US-2.3 — Read Vehicle Catalog", () => {
    it("Signed-in system admin views the vehicle catalog", async () => {
      setCurrentUser(userWithRole("admin"));
      catalog = [malibu, ford];

      await mountVehicles();

      expect(listVehicles).toHaveBeenCalled();
      expect(pageText()).toContain("Chevrolet");
      expect(pageText()).toContain("Malibu");
      expect(pageText()).toContain("Ford");
      expect(pageText()).toContain("F-150");
      expect(getVehicle).toHaveBeenCalledWith(2);
    });

    it("Maintenance views logs for a vehicle", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      getVehicle.mockResolvedValue({
        data: {
          ...ford,
          mileageLogs: [{ id: 1, vehicleId: 4, entryDate: "2026-10-01", currentMileage: 15000 }],
          serviceLogs: [{ id: 1, vehicleId: 4, entryDate: "2026-09-01", servicePerformed: "Oil change" }],
        },
      });
      await mountVehicles();

      const item = [...document.querySelectorAll(".vehicle-list-item")].find((node) =>
        node.textContent.includes("F-150")
      );
      item.click();
      await flushPromises();

      expect(pageText()).toContain("15,000 mi");
      expect(pageText()).toContain("Oil change");
    });

    it("Vehicle status is shown on the list, detail, and edit view", async () => {
      setCurrentUser(userWithRole("admin"));
      catalog = [
        { ...ford, status: "checked_out" },
        { ...malibu, status: "in_repair" },
      ];
      updateVehicle.mockResolvedValue({ data: { message: "Vehicle was updated successfully." } });
      const { wrapper } = await mountVehicles();

      expect(pageText()).toContain("Checked Out");
      expect(pageText()).toContain("In Repair");
      expect(document.querySelectorAll('[aria-label="Status: Checked Out"]').length).toBeGreaterThan(0);
      expect(document.querySelectorAll('[aria-label="Status: In Repair"]').length).toBeGreaterThan(0);

      const search = labeled(wrapper, "VTextField", "Search vehicles");
      await search.find("input").setValue("out of service");
      await flushPromises();
      expect(pageText()).toContain("No vehicles match your search.");

      await search.find("input").setValue("checked out");
      await flushPromises();
      expect(pageText()).toContain("F-150");
      expect(pageText()).not.toContain("Malibu");

      await search.find("input").setValue("");
      await flushPromises();
      await clickControl("Edit vehicle");
      expect(pageText()).toContain("Edit Vehicle");
      expect(pageText()).toContain("Checked Out");
      expect(labeled(wrapper, "VSelect", "Status")).toBeUndefined();

      await setLabeled(wrapper, "Color", "Blue");
      await clickDialogButton("Update Vehicle");
      expect(updateVehicle).toHaveBeenCalledWith(
        ford.id,
        expect.not.objectContaining({ status: expect.anything() })
      );
    });

    it("Sorts by color and year and filters by status and type", async () => {
      setCurrentUser(userWithRole("admin"));
      const fordF150 = {
        ...ford,
        id: 1,
        year: 2018,
        color: "White",
        category: "Truck",
        status: "available",
        vin: "1FTFW1E50NFA01001",
        licensePlateNumber: "OC1101",
      };
      const chevyMalibu = {
        ...malibu,
        id: 2,
        year: 2024,
        color: "Black",
        category: "Car",
        status: "in_repair",
        vin: "1G1ZD5ST5NF010002",
        licensePlateNumber: "OC4104",
      };
      const hondaOdyssey = {
        ...ford,
        id: 3,
        make: "Honda",
        model: "Odyssey",
        year: 2020,
        color: "Red",
        category: "Van",
        status: "checked_out",
        vin: "5FNRL5H64LB010003",
        licensePlateNumber: "OC5105",
      };
      catalog = [fordF150, chevyMalibu, hondaOdyssey];

      function listModelOrder() {
        return [...document.querySelectorAll(".vehicle-list-item")].map((node) => {
          const text = node.textContent;
          if (text.includes("F-150")) {
            return "F-150";
          }
          if (text.includes("Malibu")) {
            return "Malibu";
          }
          if (text.includes("Odyssey")) {
            return "Odyssey";
          }
          throw new Error(`Unexpected vehicle list item: ${text}`);
        });
      }

      async function clickSortChip(wrapper, label) {
        const wrapperChip = wrapper
          .findAll(".v-chip")
          .find((chip) => chip.text().trim() === label);
        if (wrapperChip) {
          await wrapperChip.trigger("click");
          await flushPromises();
          return;
        }

        const chip = [...document.querySelectorAll(".vehicle-sort .v-chip")].find(
          (node) => node.textContent.trim() === label
        );
        if (!chip) {
          throw new Error(`Missing sort chip ${label}`);
        }
        chip.click();
        await flushPromises();
      }

      async function clickReverseSort() {
        const button = document.querySelector(".vehicle-sort-direction");
        if (!button) {
          throw new Error("Missing reverse sort button");
        }
        button.click();
        await flushPromises();
      }

      async function clickFilterOption(groupClass, label) {
        const chip = [...document.querySelectorAll(`.${groupClass} .v-chip`)].find(
          (node) => node.textContent.trim() === label
        );
        if (!chip) {
          throw new Error(`Missing ${label} in ${groupClass}`);
        }
        chip.click();
        await flushPromises();
      }

      function filterLabels(groupClass) {
        return [...document.querySelectorAll(`.${groupClass} .v-chip`)].map((node) =>
          node.textContent.trim()
        );
      }

      const { wrapper } = await mountVehicles();

      expect(listModelOrder()).toEqual(["F-150", "Malibu", "Odyssey"]);

      await clickSortChip(wrapper, "Year");
      expect(listModelOrder()).toEqual(["Malibu", "Odyssey", "F-150"]);

      await clickReverseSort();
      expect(listModelOrder()).toEqual(["F-150", "Odyssey", "Malibu"]);

      await clickSortChip(wrapper, "Year");
      expect(listModelOrder()).toEqual(["F-150", "Malibu", "Odyssey"]);

      await clickSortChip(wrapper, "Color");
      expect(listModelOrder()).toEqual(["Malibu", "Odyssey", "F-150"]);

      await clickSortChip(wrapper, "Color");
      expect(listModelOrder()).toEqual(["F-150", "Malibu", "Odyssey"]);

      await clickSortChip(wrapper, "Status");
      expect(filterLabels("vehicle-status-filter")).toEqual([
        "Available",
        "Checked Out",
        "In Repair",
        "Out of Service",
      ]);
      expect(listModelOrder()).toEqual(["F-150", "Malibu", "Odyssey"]);

      await clickFilterOption("vehicle-status-filter", "Available");
      expect(listModelOrder()).toEqual(["F-150"]);

      await clickFilterOption("vehicle-status-filter", "Checked Out");
      expect(listModelOrder()).toEqual(["F-150", "Odyssey"]);

      await clickSortChip(wrapper, "Status");
      expect(document.querySelector(".vehicle-status-filter")).toBeNull();
      expect(listModelOrder()).toEqual(["F-150", "Malibu", "Odyssey"]);

      await clickSortChip(wrapper, "Type");
      expect(filterLabels("vehicle-type-filter")).toEqual(["Golf Cart", "Truck", "Car", "Van"]);

      await clickFilterOption("vehicle-type-filter", "Van");
      expect(listModelOrder()).toEqual(["Odyssey"]);

      await clickFilterOption("vehicle-type-filter", "Truck");
      expect(listModelOrder()).toEqual(["F-150", "Odyssey"]);

      await clickSortChip(wrapper, "Status");
      await clickFilterOption("vehicle-status-filter", "Available");
      expect(listModelOrder()).toEqual(["F-150"]);
    });

    it("Clear filters resets search, status, and type", async () => {
      setCurrentUser(userWithRole("admin"));
      const fordF150 = {
        ...ford,
        id: 1,
        category: "Truck",
        status: "available",
        licensePlateNumber: "OC1101",
      };
      const chevyMalibu = {
        ...malibu,
        id: 2,
        category: "Car",
        status: "in_repair",
        licensePlateNumber: "OC4104",
      };
      catalog = [fordF150, chevyMalibu];

      function listModelOrder() {
        return [...document.querySelectorAll(".vehicle-list-item")].map((node) => {
          if (node.textContent.includes("F-150")) {
            return "F-150";
          }
          if (node.textContent.includes("Malibu")) {
            return "Malibu";
          }
          throw new Error(`Unexpected vehicle list item: ${node.textContent}`);
        });
      }

      async function clickChip(groupClass, label) {
        const chip = [...document.querySelectorAll(`.${groupClass} .v-chip`)].find(
          (node) => node.textContent.trim() === label
        );
        if (!chip) {
          throw new Error(`Missing ${label} in ${groupClass}`);
        }
        chip.click();
        await flushPromises();
      }

      const { wrapper } = await mountVehicles();
      const search = labeled(wrapper, "VTextField", "Search vehicles");
      await search.find("input").setValue("F-150");
      await flushPromises();
      expect(listModelOrder()).toEqual(["F-150"]);

      const clearButton = wrapper
        .findAll("button")
        .find((button) => button.text().trim() === "Clear filters");
      expect(clearButton.attributes("disabled")).toBeUndefined();
      await clearButton.trigger("click");
      await flushPromises();
      expect(listModelOrder()).toEqual(["F-150", "Malibu"]);
      expect(search.find("input").element.value).toBe("");

      await clickChip("vehicle-panel", "Status");
      await clickChip("vehicle-status-filter", "Available");
      await clickChip("vehicle-panel", "Type");
      await clickChip("vehicle-type-filter", "Truck");
      expect(listModelOrder()).toEqual(["F-150"]);

      const clearAgain = wrapper
        .findAll("button")
        .find((button) => button.text().trim() === "Clear filters");
      await clearAgain.trigger("click");
      await flushPromises();

      expect(document.querySelector(".vehicle-status-filter")).toBeNull();
      expect(document.querySelector(".vehicle-type-filter")).toBeNull();
      expect(listModelOrder()).toEqual(["F-150", "Malibu"]);
      expect(clearAgain.attributes("disabled")).toBeDefined();
    });
  });

  describe("US-2.4 — Row Action Icons", () => {
    it("Row action buttons visible for a system admin", async () => {
      setCurrentUser(userWithRole("system_admin"));
      catalog = [ford];
      await mountVehicles();

      expect(document.querySelectorAll('[aria-label="Edit vehicle"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Delete vehicle"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Log mileage"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Log service"]')).toHaveLength(1);
    });

    it("Area admin row shows edit and delete", async () => {
      setCurrentUser(userWithRole("area_admin", { areaId: 5, areaName: "Athletics" }));
      catalog = [ford];
      await mountVehicles();

      expect(document.querySelectorAll('[aria-label="Edit vehicle"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Delete vehicle"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Log mileage"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Log service"]')).toHaveLength(1);
    });

    it("Maintenance row shows log actions only", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      await mountVehicles();

      expect(document.querySelectorAll('[aria-label="Log mileage"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Log service"]')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-label="Edit vehicle"]')).toHaveLength(0);
      expect(document.querySelectorAll('[aria-label="Delete vehicle"]')).toHaveLength(0);
    });
  });

  describe("US-2.5 — Edit Vehicle", () => {
    it("Signed-in system admin updates vehicle details", async () => {
      setCurrentUser(userWithRole("admin"));
      catalog = [{ ...ford, color: "White" }];
      updateVehicle.mockImplementation(async (_id, body) => {
        catalog = [{ ...catalog[0], ...body }];
        return { data: { message: "Vehicle was updated successfully." } };
      });
      const { wrapper } = await mountVehicles();

      await clickControl("Edit vehicle");
      expect(pageText()).toContain("Edit Vehicle");
      await setLabeled(wrapper, "Color", "Blue");
      await clickDialogButton("Update Vehicle");

      expect(pageText()).toContain("Blue");
      expect(pageText()).toContain("Ford F-150 updated successfully!");
    });
  });

  describe("US-2.6 — Delete Vehicle", () => {
    it("Signed-in system admin deletes a vehicle with confirmation", async () => {
      setCurrentUser(userWithRole("admin"));
      catalog = [ford];
      deleteVehicle.mockImplementation(async () => {
        catalog = [];
        return { data: { message: "Vehicle was deleted successfully!" } };
      });
      await mountVehicles();

      await clickControl("Delete vehicle");
      expect(pageText()).toContain("Delete this vehicle?");
      await clickDialogButton("Delete");

      expect(pageText()).not.toContain("F-150");
      expect(pageText()).toContain("Vehicle deleted successfully!");
    });

    it("Cancelled delete leaves the vehicle", async () => {
      setCurrentUser(userWithRole("admin"));
      catalog = [ford];
      await mountVehicles();

      await clickControl("Delete vehicle");
      await clickDialogButton("Cancel");

      expect(pageText()).toContain("F-150");
      expect(deleteVehicle).not.toHaveBeenCalled();
    });
  });

  describe("US-2.7 — Role-Based Access Control", () => {
    it("Requestor vehicle access is restricted", async () => {
      setCurrentUser(userWithRole("requestor"));

      await router.push("/vehicle");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
    });
  });

  describe("US-2.8 — Log Mileage and Service", () => {
    it("Maintenance logs mileage on a vehicle", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      logMileage.mockResolvedValue({
        status: 201,
        data: { id: 1, vehicleId: 4, entryDate: "2026-10-01", currentMileage: 15000 },
      });
      getVehicle.mockResolvedValueOnce({
        data: { ...ford, mileageLogs: [], serviceLogs: [] },
      });
      getVehicle.mockResolvedValueOnce({
        data: {
          ...ford,
          mileageLogs: [{ id: 1, vehicleId: 4, entryDate: "2026-10-01", currentMileage: 15000 }],
          serviceLogs: [],
        },
      });
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Mileage date", "2026-10-01");
      await setLabeled(wrapper, "Current mileage", "15000");
      await clickControl("Log mileage");

      expect(logMileage).toHaveBeenCalledWith(4, { entryDate: "2026-10-01", currentMileage: 15000 });
      expect(pageText()).toContain("Mileage logged successfully!");
      expect(pageText()).toContain("15,000 mi");
    });

    it("Maintenance logs a service on a vehicle", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      logService.mockResolvedValue({
        status: 201,
        data: { id: 1, vehicleId: 4, entryDate: "2026-09-01", servicePerformed: "Oil change" },
      });
      getVehicle.mockResolvedValueOnce({
        data: { ...ford, mileageLogs: [], serviceLogs: [] },
      });
      getVehicle.mockResolvedValueOnce({
        data: {
          ...ford,
          mileageLogs: [],
          serviceLogs: [{ id: 1, vehicleId: 4, entryDate: "2026-09-01", servicePerformed: "Oil change" }],
        },
      });
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Service date", "2026-09-01");
      await setLabeled(wrapper, "Service performed", "Oil change");
      await clickControl("Log service");
      expect(logService).not.toHaveBeenCalled();
      expect(pageText()).toContain("Optional comment for Oil change");
      await clickDialogButton("Log service");

      expect(logService).toHaveBeenCalledWith(4, {
        entryDate: "2026-09-01",
        servicePerformed: "Oil change",
      });
      expect(pageText()).toContain("Service logged successfully!");
      expect(pageText()).toContain("Oil change");
    });

    it("Mileage that is not above the previous mileage shows the mileage message", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      getVehicle.mockResolvedValue({
        data: {
          ...ford,
          mileageLogs: [{ id: 1, vehicleId: 4, entryDate: "2026-10-01", currentMileage: 15000 }],
          serviceLogs: [],
        },
      });
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Current mileage", "15000");
      await clickControl("Log mileage");

      expect(pageText()).toContain("Current mileage must be greater than the previous mileage of 15000.");
      expect(pageText()).toContain("Must be greater than 15,000 mi");
      expect(logMileage).not.toHaveBeenCalled();
    });

    it("Maintenance logs a custom service with a comment", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      logService.mockResolvedValue({
        status: 201,
        data: {
          id: 1,
          vehicleId: 4,
          entryDate: "2026-09-01",
          servicePerformed: "Windshield chip repair",
          comments: "Small chip on the driver side.",
        },
      });
      getVehicle.mockResolvedValueOnce({
        data: { ...ford, mileageLogs: [], serviceLogs: [] },
      });
      getVehicle.mockResolvedValueOnce({
        data: {
          ...ford,
          mileageLogs: [],
          serviceLogs: [
            {
              id: 1,
              vehicleId: 4,
              entryDate: "2026-09-01",
              servicePerformed: "Windshield chip repair",
              comments: "Small chip on the driver side.",
            },
          ],
        },
      });
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Service date", "2026-09-01");
      await setLabeled(wrapper, "Service performed", "Windshield chip repair");
      await clickControl("Log service");
      expect(logService).not.toHaveBeenCalled();
      await setDialogLabeled(wrapper, "Comments", "Small chip on the driver side.");
      await clickDialogButton("Log service");

      expect(logService).toHaveBeenCalledWith(4, {
        entryDate: "2026-09-01",
        servicePerformed: "Windshield chip repair",
        comments: "Small chip on the driver side.",
      });
      expect(pageText()).toContain("Service logged successfully!");
      expect(pageText()).toContain("Windshield chip repair");
      expect(pageText()).toContain("Small chip on the driver side.");
    });

    it("Maintenance adds a comment to an existing service", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      const serviceLogs = [
        {
          id: 1,
          vehicleId: 4,
          entryDate: "2026-09-01",
          servicePerformed: "Oil change",
          comments: null,
        },
      ];
      getVehicle.mockImplementation(async () => ({
        data: { ...ford, mileageLogs: [], serviceLogs: serviceLogs.map((entry) => ({ ...entry })) },
      }));
      updateServiceComment.mockImplementation(async (_vehicleId, _logId, body) => {
        serviceLogs[0] = { ...serviceLogs[0], comments: body.comments };
        return { data: { ...serviceLogs[0] } };
      });
      const { wrapper } = await mountVehicles();

      expect(pageText()).toContain("No comment");
      await clickControl("Add comment for Oil change");
      expect(pageText()).toContain("Oil change on");
      await setDialogLabeled(wrapper, "Comments", "Used 5W-30.");
      await clickDialogButton("Save comment");

      expect(updateServiceComment).toHaveBeenCalledWith(4, 1, { comments: "Used 5W-30." });
      expect(pageText()).toContain("Comment saved.");
      expect(pageText()).toContain("Used 5W-30.");
    });

    it("Future mileage date shows the date message", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Mileage date", "2099-01-01");
      await setLabeled(wrapper, "Current mileage", "15000");
      await clickControl("Log mileage");

      expect(pageText()).toContain("Date cannot be in the future.");
      expect(logMileage).not.toHaveBeenCalled();
    });

    it("Future service date shows the date message", async () => {
      setCurrentUser(userWithRole("maintenance"));
      catalog = [ford];
      const { wrapper } = await mountVehicles();

      await setLabeled(wrapper, "Service date", "2099-01-01");
      await setLabeled(wrapper, "Service performed", "Oil change");
      await clickControl("Log service");

      expect(pageText()).toContain("Date cannot be in the future.");
      expect(logService).not.toHaveBeenCalled();
    });
  });
});
