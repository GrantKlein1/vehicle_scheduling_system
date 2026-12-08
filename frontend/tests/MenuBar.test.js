/**
 * Feature 1 — User Authentication & Session Management
 * Spec: features/feature-1-user-auth.md
 */
import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import { clearCurrentUser, setCurrentUser } from "../src/config/session.js";
import { logout } from "../src/services/authServices.js";
import { createTestRouter, mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/authServices.js", () => ({
  loginWithGoogle: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("../src/services/vehicleServices.js", () => ({
  listVehicles: vi.fn().mockResolvedValue({ data: [] }),
  getVehicle: vi.fn(),
  createVehicle: vi.fn(),
  updateVehicle: vi.fn(),
  deleteVehicle: vi.fn(),
  logMileage: vi.fn(),
  logService: vi.fn(),
}));

const catalogLabels = ["Vehicle", "Driver", "Destination", "Area", "Reservation"];

function userWithRole(role, extra = {}) {
  return {
    userId: 1,
    email: "person@eagles.oc.edu",
    fName: "Jane",
    lName: "Doe",
    role,
    areaId: null,
    areaName: null,
    token: "session-token",
    ...extra,
  };
}

async function openAccountMenu(wrapper) {
  const profile = wrapper.find(".menu-bar__profile");
  if (profile.exists() && profile.attributes("aria-expanded") !== "true") {
    await profile.trigger("click");
  }
}

async function mountApp(path, user = null) {
  clearCurrentUser();
  if (user) {
    setCurrentUser(user);
  }
  const router = await createTestRouter(path);
  const mounted = await mountWithPlugins(App, { router });
  return { ...mounted, router };
}

describe("Feature 1 — User Authentication & Session Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-1.4 — Sign out", () => {
    it("User signs out", async () => {
      const { wrapper, router } = await mountApp("/", userWithRole("requestor"));
      await openAccountMenu(wrapper);

      const button = wrapper.findAll("button").find((node) => node.text().includes("Sign out"));
      await button.trigger("click");
      await flushPromises();

      expect(logout).toHaveBeenCalled();
      expect(localStorage.getItem("user")).toBeNull();
      expect(router.currentRoute.value.name).toBe("login");
      expect(wrapper.find(".menu-bar").exists()).toBe(true);
      expect(wrapper.text()).not.toContain("Sign out");
    });
  });

  describe("US-1.6 — Role-based MenuBar", () => {
    it("MenuBar is visible on the login page", async () => {
      const { wrapper } = await mountApp("/login");

      expect(wrapper.find(".menu-bar").exists()).toBe(true);
      expect(wrapper.text()).not.toContain("Sign out");
      for (const label of catalogLabels) {
        expect(wrapper.text()).not.toContain(label);
      }
    });

    it("Signed-in user sees Sign out in MenuBar", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));
      await openAccountMenu(wrapper);

      expect(wrapper.find(".menu-bar").exists()).toBe(true);
      expect(wrapper.text()).toContain("Sign out");
      expect(wrapper.text()).toContain("Jane Doe");
      expect(wrapper.text()).toContain("Requestor");
    });

    it("Requestor MenuBar in Feature 1 has Sign out but no catalog links yet", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));
      await openAccountMenu(wrapper);

      expect(wrapper.text()).toContain("Sign out");
      for (const label of catalogLabels.filter((item) => item !== "Reservation")) {
        expect(wrapper.text()).not.toContain(label);
      }
    });

    it("System admin MenuBar shows the role label, Sign out, and Vehicle", async () => {
      const { wrapper } = await mountApp("/", userWithRole("system_admin"));
      await openAccountMenu(wrapper);

      expect(wrapper.text()).toContain("Sign out");
      expect(wrapper.text()).toContain("System Admin");
      expect(wrapper.text()).toContain("Vehicle");
      for (const label of catalogLabels.filter(
        (item) =>
          item !== "Vehicle" &&
          item !== "Driver" &&
          item !== "Destination" &&
          item !== "Area" &&
          item !== "Reservation"
      )) {
        expect(wrapper.text()).not.toContain(label);
      }
    });

    it("Legacy admin MenuBar is shown as System Admin and includes Vehicle", async () => {
      const { wrapper } = await mountApp("/", userWithRole("admin"));
      await openAccountMenu(wrapper);

      expect(wrapper.text()).toContain("System Admin");
      expect(wrapper.text()).toContain("Sign out");
      expect(wrapper.text()).toContain("Vehicle");
      for (const label of catalogLabels.filter(
        (item) =>
          item !== "Vehicle" &&
          item !== "Driver" &&
          item !== "Destination" &&
          item !== "Area" &&
          item !== "Reservation"
      )) {
        expect(wrapper.text()).not.toContain(label);
      }
    });

    it("Area admin MenuBar shows the assigned area and Vehicle", async () => {
      const { wrapper } = await mountApp(
        "/",
        userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
      );
      await openAccountMenu(wrapper);

      expect(wrapper.text()).toContain("Sign out");
      expect(wrapper.text()).toContain("Area Admin · Athletics");
      expect(wrapper.find(".menu-bar__nav").text()).toContain("Vehicle");
      const buttonText = wrapper.findAll("button, a").map((node) => node.text());
      for (const label of catalogLabels.filter(
        (item) =>
          item !== "Driver" &&
          item !== "Destination" &&
          item !== "Vehicle" &&
          item !== "Reservation"
      )) {
        expect(buttonText.some((text) => text.trim() === label)).toBe(false);
      }
    });

    it("Requestor MenuBar has no Email item", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));
      const labels = wrapper.findAll("button, a").map((node) => node.text().trim());
      expect(labels).not.toContain("Email");
    });

    it("System admin MenuBar has no Email item", async () => {
      const { wrapper } = await mountApp("/", userWithRole("system_admin"));
      const labels = wrapper.findAll("button, a").map((node) => node.text().trim());
      expect(labels).not.toContain("Email");
    });

    it("Maintenance MenuBar has no Email item", async () => {
      const { wrapper } = await mountApp("/", userWithRole("maintenance"));
      const labels = wrapper.findAll("button, a").map((node) => node.text().trim());
      expect(labels).not.toContain("Email");
    });

    it("Maintenance MenuBar shows Sign out and Vehicle", async () => {
      const { wrapper } = await mountApp("/", userWithRole("maintenance"));
      await openAccountMenu(wrapper);

      expect(wrapper.text()).toContain("Sign out");
      expect(wrapper.text()).toContain("Maintenance");
      expect(wrapper.text()).toContain("Vehicle");
      for (const label of catalogLabels.filter(
        (item) => item !== "Vehicle" && item !== "Driver" && item !== "Destination"
      )) {
        expect(wrapper.text()).not.toContain(label);
      }
    });
  });
});

describe("Feature 2 — Vehicle Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-2.1 — View Vehicle List Page", () => {
    it("Area admin sees Vehicle in the menu", async () => {
      const { wrapper } = await mountApp(
        "/",
        userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
      );

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Vehicle");
    });

    it("Requestor does not see Vehicle in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));

      expect(wrapper.text()).not.toContain("Vehicle");
    });

    it("Admin sees their name and Sign out on the vehicle page", async () => {
      const { wrapper } = await mountApp("/vehicle", userWithRole("admin"));
      await openAccountMenu(wrapper);

      expect(wrapper.find(".menu-bar__nav").exists()).toBe(true);
      expect(wrapper.find(".menu-bar__session").text()).toContain("Jane Doe");
      expect(wrapper.find(".menu-bar__signout").text()).toContain("Sign out");
      const labels = wrapper.findAll(".menu-bar__nav .menu-bar__item").map((item) => item.text());
      expect(labels).toEqual([
        "Management",
        "Users",
        "Vehicle",
        "Destination",
        "Driver",
        "Area",
        "Reservation",
      ]);
    });

    it("Maintenance sees their name and Sign out on the vehicle page", async () => {
      const { wrapper } = await mountApp("/vehicle", userWithRole("maintenance"));
      await openAccountMenu(wrapper);

      expect(wrapper.find(".menu-bar__session").text()).toContain("Jane Doe");
      expect(wrapper.find(".menu-bar__session").text()).toContain("Sign out");
      expect(wrapper.find(".menu-bar__nav").text()).toContain("Vehicle");
    });

    it("Requestor keeps their name and Sign out with no catalog links", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));
      await openAccountMenu(wrapper);

      expect(wrapper.find(".menu-bar__session").text()).toContain("Jane Doe");
      expect(wrapper.find(".menu-bar__session").text()).toContain("Sign out");
      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Vehicle");
    });
  });

  describe("US-2.7 — Role-Based Access Control", () => {
    it("Requestor vehicle access is restricted", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));

      expect(wrapper.text()).not.toContain("Vehicle");
    });
  });
});
describe("Feature 8 — Management MenuBar integration", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
  });

  it("System admin sees Management nav item in MenuBar", async () => {
    const { wrapper } = await mountApp("/", userWithRole("admin"));
    expect(wrapper.find(".menu-bar__nav").text()).toContain("Management");
  });

  it("Area admin sees Management nav item in MenuBar", async () => {
    const { wrapper } = await mountApp(
      "/",
      userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
    );
    expect(wrapper.find(".menu-bar__nav").text()).toContain("Management");
  });

  it("Maintenance sees Management nav item in MenuBar", async () => {
    const { wrapper } = await mountApp("/", userWithRole("maintenance"));
    expect(wrapper.find(".menu-bar__nav").text()).toContain("Management");
  });

  it("Requestor does not see Management nav item in MenuBar", async () => {
    const { wrapper } = await mountApp("/", userWithRole("requestor"));
    expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Management");
  });
});

describe("Feature 3 — Driver Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-3.6 — Role-Based Menu Access", () => {
    it("Requestor does not see Driver in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));

      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Driver");
    });

    it("Area admin sees Driver in the menu", async () => {
      const { wrapper } = await mountApp(
        "/",
        userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
      );

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Driver");
    });

    it("Signed-out menu does not show Driver", async () => {
      const { wrapper } = await mountApp("/login");

      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Driver");
    });
  });
});

describe("Feature 4 — Destination Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-4.6 — Role-Based Menu Access", () => {
    it("System admin sees Destination in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("system_admin"));

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Destination");
    });

    it("Area admin sees Destination in the menu", async () => {
      const { wrapper } = await mountApp(
        "/",
        userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
      );

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Destination");
    });

    it("Maintenance user sees Destination in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("maintenance"));

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Destination");
    });

    it("Requestor does not see Destination in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));

      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Destination");
    });

    it("Signed-out menu does not show Destination", async () => {
      const { wrapper } = await mountApp("/login");

      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Destination");
    });
  });
});

describe("Feature 6 — Reservation Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-6.1 — View Reservations List", () => {
    it("Maintenance user cannot access reservations", async () => {
      const { wrapper } = await mountApp("/", userWithRole("maintenance"));

      expect(wrapper.find(".menu-bar__nav").text()).not.toContain("Reservation");
    });

    it("Requestor sees Reservation in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("requestor"));

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Reservation");
    });

    it("Area admin sees Reservation in the menu", async () => {
      const { wrapper } = await mountApp(
        "/",
        userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
      );

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Reservation");
    });

    it("System admin sees Reservation in the menu", async () => {
      const { wrapper } = await mountApp("/", userWithRole("system_admin"));

      expect(wrapper.find(".menu-bar__nav").text()).toContain("Reservation");
    });
  });
});

describe("Feature 10 — User Management", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  function navLabels(wrapper) {
    return wrapper.findAll(".menu-bar__nav .menu-bar__item").map((item) => item.text().trim());
  }

  describe("US-10.5 — Open Users from the menu", () => {
  it("System admin sees Users in the menu", async () => {
    const { wrapper } = await mountApp("/", userWithRole("system_admin"));

    expect(navLabels(wrapper)).toContain("Users");
  });

  it("Legacy admin sees Users in the menu", async () => {
    const { wrapper } = await mountApp("/", userWithRole("admin"));

    expect(navLabels(wrapper)).toContain("Users");
  });
  });

  describe("US-10.6 — Area admins view and edit users", () => {
  it("Area admin sees Users in the menu", async () => {
    const { wrapper } = await mountApp(
      "/",
      userWithRole("area_admin", { areaId: 5, areaName: "Athletics" })
    );

    expect(navLabels(wrapper)).toContain("Users");
    expect(navLabels(wrapper)[0]).toBe("Management");
    expect(navLabels(wrapper)[1]).toBe("Users");
  });
  });

  describe("US-10.4 — Restrict user maintenance to system admins", () => {

  it("Requestor does not see Users in the menu", async () => {
    const { wrapper } = await mountApp("/", userWithRole("requestor"));

    expect(navLabels(wrapper)).not.toContain("Users");
  });

  it("Maintenance does not see Users in the menu", async () => {
    const { wrapper } = await mountApp("/", userWithRole("maintenance"));

    expect(navLabels(wrapper)).not.toContain("Users");
  });

  it("Signed-out menu does not show Users", async () => {
    const { wrapper } = await mountApp("/login");

    expect(navLabels(wrapper)).not.toContain("Users");
  });
  });
});

describe("Feature 9 — AI Assistant", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearCurrentUser();
    logout.mockReset();
    logout.mockResolvedValue({ data: { message: "Signed out." } });
  });

  describe("US-9.6", () => {
    it("History cleared on logout", async () => {
      clearCurrentUser();
      sessionStorage.setItem(
        "assistantHistory",
        JSON.stringify({
          messages: [
            { role: "user", content: "Which of my reservations are still pending?" },
            { role: "assistant", content: "You have one pending reservation." },
          ],
          draft: null,
        })
      );
      setCurrentUser(userWithRole("requestor"));

      const router = await createTestRouter("/");
      const { wrapper } = await mountWithPlugins(App, { router });
      await flushPromises();

      expect(sessionStorage.getItem("assistantHistory")).not.toBeNull();
      expect(wrapper.find(".assistant-drawer").exists()).toBe(true);

      await openAccountMenu(wrapper);
      const button = wrapper.findAll("button").find((node) => node.text().includes("Sign out"));
      await button.trigger("click");
      await flushPromises();

      expect(sessionStorage.getItem("assistantHistory")).toBeNull();
      expect(wrapper.find(".assistant-drawer").exists()).toBe(false);
      expect(wrapper.find("[aria-label='Open assistant']").exists()).toBe(false);
      wrapper.unmount();
    });
  });
});

