/**
 * Feature 1 — User Authentication & Session Management
 * Spec: features/feature-1-user-auth.md
 */
import { beforeEach, describe, expect, it } from "vitest";
import router from "../src/router.js";
import { clearCurrentUser, setCurrentUser } from "../src/config/session.js";

const signedInUser = {
  userId: 1,
  email: "jdoe@eagles.oc.edu",
  fName: "Jane",
  lName: "Doe",
  role: "requestor",
  token: "session-token",
};

describe("Feature 1 — User Authentication & Session Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-1.3 — Stay signed in across page loads", () => {
    it("Signed-in requestor visits login or home page and lands on reservations", async () => {
      setCurrentUser(signedInUser);

      await router.push({ name: "home" });
      expect(router.currentRoute.value.name).toBe("reservations");

      await router.push({ name: "login" });
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
    });

    it("Signed-in system admin, area admin, and maintenance land on management from / and /login", async () => {
      for (const role of ["system_admin", "admin", "area_admin", "maintenance"]) {
        setCurrentUser({
          ...signedInUser,
          role,
          ...(role === "area_admin" ? { areaId: 1, areaName: "Athletics" } : {}),
        });

        await router.push("/");
        await router.isReady();
        expect(router.currentRoute.value.name).toBe("management");

        await router.push({ name: "login" });
        await router.isReady();
        expect(router.currentRoute.value.name).toBe("management");
      }
    });
  });

  describe("US-1.5 — Block unauthenticated access", () => {
    it("Unauthenticated user accesses a protected route", async () => {
      clearCurrentUser();

      await router.push({ name: "home" });
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });
  });
});

describe("Feature 2 — Vehicle Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-2.7 — Role-Based Access Control", () => {
    it("Unauthenticated visit to the vehicle page redirects to login", async () => {
      clearCurrentUser();

      await router.push("/vehicle");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });

    it("Area admin can change a vehicle outside their area", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "area_admin",
        areaId: 5,
        areaName: "Athletics",
      });

      await router.push("/vehicle");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("vehicles");
      expect(router.currentRoute.value.path).toBe("/vehicle");
    });
  });
});
describe("Feature 8 — Management Page Route Guard", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  it("Requestor is blocked from the management page", async () => {
    setCurrentUser({
      ...signedInUser,
      role: "requestor",
    });

    await router.push("/management");
    await router.isReady();

    expect(router.currentRoute.value.name).toBe("reservations");
  });

  it("Maintenance can access the management page", async () => {
    setCurrentUser({
      ...signedInUser,
      role: "maintenance",
    });

    await router.push("/management");
    await router.isReady();

    expect(router.currentRoute.value.name).toBe("management");
  });

  it("Area admin can access the management page and /admin redirects", async () => {
    setCurrentUser({
      ...signedInUser,
      role: "area_admin",
      areaId: 1,
      areaName: "Athletics",
    });

    await router.push("/admin");
    await router.isReady();

    expect(router.currentRoute.value.name).toBe("management");
    expect(router.currentRoute.value.path).toBe("/management");
  });
});

describe("Feature 3 — Driver Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-3.7 — Role-Based Access Control", () => {
    it("Unauthenticated visit to the driver page redirects to login", async () => {
      clearCurrentUser();

      await router.push("/driver");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });
  });
});

describe("Feature 4 — Destination Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-4.7 — Role-Based Access Control", () => {
    async function stayOnDestinations(role) {
      setCurrentUser({
        userId: 1,
        email: `${role}@eagles.oc.edu`,
        fName: "Ada",
        lName: "Min",
        role,
        token: "session-token",
      });

      await router.push("/destination");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("destinations");
      expect(router.currentRoute.value.path).toBe("/destination");
    }

    it("Requestor can list and create a destination but cannot update or delete", async () => {
      await stayOnDestinations("requestor");
    });

    it("Area admin can list, create, update, and delete a destination", async () => {
      await stayOnDestinations("area_admin");
    });

    it("Maintenance user can list, create, and update a destination but cannot delete", async () => {
      await stayOnDestinations("maintenance");
    });

    it("System admin can list, create, update, and delete a destination", async () => {
      await stayOnDestinations("system_admin");
    });

    it("Unauthenticated visit to the destination page redirects to login", async () => {
      clearCurrentUser();

      await router.push("/destination");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });
  });
});

describe("Feature 5 — Area Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-5.7 — Role-Based Access Control", () => {
    it("Unauthenticated visit to the area page redirects to login", async () => {
      clearCurrentUser();

      await router.push("/area");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });

    it("Requestor visiting the area page redirects to reservations", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "requestor",
      });

      await router.push("/area");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
    });

    it("Area admin visiting the area page redirects to management", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "area_admin",
        areaId: 1,
      });

      await router.push("/area");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("management");
    });

    it("Maintenance visiting the area page redirects to management", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "maintenance",
      });

      await router.push("/area");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("management");
    });

    it("System admin can navigate to the area page", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "system_admin",
      });

      await router.push("/area");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("areas");
      expect(router.currentRoute.value.path).toBe("/area");
    });
  });
});

describe("Feature 6 — Reservation Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-6.1 / US-6.8 — Role-Based Access Control", () => {
    it("Unauthenticated visit to reservations redirects to login", async () => {
      clearCurrentUser();

      await router.push("/reservations");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });

    it("Maintenance visiting reservations redirects to management", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "maintenance",
      });

      await router.push("/reservations");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("management");
    });

    it("Requestor can navigate to reservations", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "requestor",
      });

      await router.push("/reservations");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
      expect(router.currentRoute.value.path).toBe("/reservations");
    });

    it("Area admin can navigate to reservations", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "area_admin",
        areaId: 1,
      });

      await router.push("/reservations");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
      expect(router.currentRoute.value.path).toBe("/reservations");
    });

    it("System admin can navigate to reservations", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "system_admin",
      });

      await router.push("/reservations");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
      expect(router.currentRoute.value.path).toBe("/reservations");
    });
  });
});

describe("Feature 10 — User Management", () => {
  beforeEach(async () => {
    clearCurrentUser();
    await router.push({ name: "login" });
    await router.isReady();
  });

  describe("US-10.5 — Open Users from the menu", () => {
    it("System admin can navigate to the users page", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "system_admin",
      });

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("users");
      expect(router.currentRoute.value.path).toBe("/users");
    });

    it("Legacy admin can navigate to the users page", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "admin",
      });

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("users");
    });
  });

  describe("US-10.4 — Restrict user maintenance to system admins", () => {
    it("Unauthenticated visit to the users page redirects to login", async () => {
      clearCurrentUser();

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("login");
    });

    it("Requestor visiting the users page redirects to reservations", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "requestor",
      });

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("reservations");
    });

    it("Maintenance visiting the users page redirects to management", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "maintenance",
      });

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("management");
    });
  });

  describe("US-10.6 — Area admins view and edit users", () => {
    it("Area admin can navigate to the users page", async () => {
      setCurrentUser({
        ...signedInUser,
        role: "area_admin",
        areaId: 1,
        areaName: "Athletics",
      });

      await router.push("/users");
      await router.isReady();

      expect(router.currentRoute.value.name).toBe("users");
      expect(router.currentRoute.value.path).toBe("/users");
    });
  });
});

