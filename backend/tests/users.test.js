/**
 * Feature 10 — User Management
 * Spec: features/feature-10-user-management.md
 */
import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import { syncTestDatabase, createUser, createSession } from "./helpers.js";
import { ROLES } from "../app/authorization/roles.js";

async function signIn(role, areaId = null, email = null) {
  const userEmail = email || `${role}-${Date.now()}-${Math.random()}@eagles.oc.edu`;
  const user = await createUser({
    role,
    areaId,
    email: userEmail,
    googleSub: `sub-${userEmail}`,
  });
  const session = await createSession(user);
  return { token: session.token, user };
}

function authed(token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const call = (method, url) => {
    const req = request(app)[method](url);
    return token ? req.set(headers) : req;
  };
  return {
    get: (url) => call("get", url),
    put: (url) => call("put", url),
    delete: (url) => call("delete", url),
  };
}

describe("Feature 10 — User Management", () => {
  let systemAdmin;
  let athletics;

  beforeEach(async () => {
    await syncTestDatabase();
    athletics = await db.area.create({
      name: "Athletics",
      notificationEmail: "athletics@eagles.oc.edu",
    });
    systemAdmin = await signIn(ROLES.SYSTEM_ADMIN, null, "admin@eagles.oc.edu");
  });

  describe("US-10.1 — View system users", () => {
  it("System admin lists users with area names", async () => {
    await createUser({
      fName: "Casey",
      lName: "Coach",
      email: "coach@eagles.oc.edu",
      googleSub: "google-sub-coach",
      role: ROLES.AREA_ADMIN,
      areaId: athletics.id,
    });

    const response = await authed(systemAdmin.token).get("/api/user/users");

    expect(response.status).toBe(200);
    const coach = response.body.find((user) => user.email === "coach@eagles.oc.edu");
    expect(coach).toMatchObject({
      fName: "Casey",
      lName: "Coach",
      role: ROLES.AREA_ADMIN,
      areaId: athletics.id,
      areaName: "Athletics",
    });
    expect(coach.googleSub).toBeUndefined();
  });
  });

  describe("US-10.2 — Change a user's role and area", () => {
  it("System admin changes a requestor to maintenance and clears any area", async () => {
    const requestor = await createUser({
      email: "jdoe@eagles.oc.edu",
      googleSub: "google-sub-jane",
      role: ROLES.REQUESTOR,
    });

    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${requestor.id}`)
      .send({ role: ROLES.MAINTENANCE, areaId: athletics.id });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("User was updated successfully.");
    expect(response.body.user).toMatchObject({
      id: requestor.id,
      role: ROLES.MAINTENANCE,
      areaId: null,
      areaName: null,
    });
  });

  it("System admin assigns an area admin", async () => {
    const requestor = await createUser({
      email: "coach2@eagles.oc.edu",
      googleSub: "google-sub-coach2",
      role: ROLES.REQUESTOR,
    });

    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${requestor.id}`)
      .send({ role: ROLES.AREA_ADMIN, areaId: athletics.id });

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      role: ROLES.AREA_ADMIN,
      areaId: athletics.id,
      areaName: "Athletics",
    });
  });

  it("Area admin role without an area returns 400", async () => {
    const requestor = await createUser({
      email: "noarea@eagles.oc.edu",
      googleSub: "google-sub-noarea",
    });

    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${requestor.id}`)
      .send({ role: ROLES.AREA_ADMIN });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "An area admin must be assigned to an area." });
  });

  it("Unknown area returns 400", async () => {
    const requestor = await createUser({
      email: "missingarea@eagles.oc.edu",
      googleSub: "google-sub-missingarea",
    });

    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${requestor.id}`)
      .send({ role: ROLES.AREA_ADMIN, areaId: 9999 });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "An area admin must be assigned to an existing area.",
    });
  });

  it("Invalid role returns 400", async () => {
    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${systemAdmin.user.id}`)
      .send({ role: "owner" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Role must be requestor, system_admin, area_admin, or maintenance.",
    });
  });

  it("Missing user returns 404", async () => {
    const response = await authed(systemAdmin.token)
      .put("/api/user/users/9999")
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "User with id=9999 not found." });
  });
  });

  describe("US-10.3 — Keep one system admin", () => {
  it("Refuses to remove the last system admin", async () => {
    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${systemAdmin.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "At least one system admin is required." });
    const refreshed = await db.user.findByPk(systemAdmin.user.id);
    expect(refreshed.role).toBe(ROLES.SYSTEM_ADMIN);
  });

  it("Allows demoting a system admin when another one remains", async () => {
    const second = await signIn(ROLES.SYSTEM_ADMIN, null, "second-admin@eagles.oc.edu");

    const response = await authed(systemAdmin.token)
      .put(`/api/user/users/${second.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(200);
    const refreshed = await db.user.findByPk(second.user.id);
    expect(refreshed.role).toBe(ROLES.REQUESTOR);
  });

  it("Refuses to delete the last system admin", async () => {
    const response = await authed(systemAdmin.token).delete(
      `/api/user/users/${systemAdmin.user.id}`
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "At least one system admin is required." });
    const refreshed = await db.user.findByPk(systemAdmin.user.id);
    expect(refreshed).not.toBeNull();
    expect(refreshed.role).toBe(ROLES.SYSTEM_ADMIN);
  });
  });

  describe("US-10.4 — Restrict user maintenance to system admins", () => {
  it.each([
    ["requestor", ROLES.REQUESTOR],
    ["maintenance", ROLES.MAINTENANCE],
  ])("%s cannot list, update, or delete users", async (_label, role) => {
    const caller = await signIn(role);

    const list = await authed(caller.token).get("/api/user/users");
    const areas = await authed(caller.token).get("/api/user/areas");
    const update = await authed(caller.token)
      .put(`/api/user/users/${systemAdmin.user.id}`)
      .send({ role: ROLES.REQUESTOR });
    const remove = await authed(caller.token).delete(`/api/user/users/${systemAdmin.user.id}`);

    expect(list.status).toBe(403);
    expect(list.body).toEqual({ message: "Admin role required." });
    expect(areas.status).toBe(403);
    expect(areas.body).toEqual({ message: "Admin role required." });
    expect(update.status).toBe(403);
    expect(update.body).toEqual({ message: "Admin role required." });
    expect(remove.status).toBe(403);
    expect(remove.body).toEqual({ message: "System admin role required." });
  });

  it("Missing token returns 401", async () => {
    const response = await authed(null).get("/api/user/users");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Unauthorized! No token provided." });
  });
  });

  describe("US-10.6 — Area admins view and edit users", () => {
  it("Area admin lists users", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id, "coach@eagles.oc.edu");

    const response = await authed(caller.token).get("/api/user/users");

    expect(response.status).toBe(200);
    expect(response.body.map((user) => user.email)).toEqual(
      expect.arrayContaining(["admin@eagles.oc.edu", "coach@eagles.oc.edu"])
    );
    expect(response.body[0]).not.toHaveProperty("googleSub");
  });

  it("Area admin updates a requestor", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);
    const requestor = await signIn(ROLES.REQUESTOR);

    const response = await authed(caller.token)
      .put(`/api/user/users/${requestor.user.id}`)
      .send({ role: ROLES.MAINTENANCE, areaId: athletics.id });

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe(ROLES.MAINTENANCE);
    expect(response.body.user.areaId).toBeNull();
  });

  it("Area admin cannot assign the system admin role", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);
    const requestor = await signIn(ROLES.REQUESTOR);

    const response = await authed(caller.token)
      .put(`/api/user/users/${requestor.user.id}`)
      .send({ role: ROLES.SYSTEM_ADMIN });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "Area admins cannot assign the system admin role." });
    const refreshed = await db.user.findByPk(requestor.user.id);
    expect(refreshed.role).toBe(ROLES.REQUESTOR);
  });

  it("Area admin updates a maintenance user", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);
    const maintenance = await signIn(ROLES.MAINTENANCE);

    const response = await authed(caller.token)
      .put(`/api/user/users/${maintenance.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe(ROLES.REQUESTOR);
    expect(response.body.user.areaId).toBeNull();
  });

  it("Area admin cannot change an area admin", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);
    const other = await signIn(ROLES.AREA_ADMIN, athletics.id, "other-admin@eagles.oc.edu");

    const response = await authed(caller.token)
      .put(`/api/user/users/${other.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "Area admins cannot change an area admin." });
    const refreshed = await db.user.findByPk(other.user.id);
    expect(refreshed.role).toBe(ROLES.AREA_ADMIN);
  });

  it("Area admin cannot change a system admin", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);

    const response = await authed(caller.token)
      .put(`/api/user/users/${systemAdmin.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "Area admins cannot change a system admin." });
    const refreshed = await db.user.findByPk(systemAdmin.user.id);
    expect(refreshed.role).toBe(ROLES.SYSTEM_ADMIN);
  });

  it("Area admin cannot delete a user", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);
    const requestor = await signIn(ROLES.REQUESTOR);

    const response = await authed(caller.token).delete(`/api/user/users/${requestor.user.id}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "System admin role required." });
    const refreshed = await db.user.findByPk(requestor.user.id);
    expect(refreshed).not.toBeNull();
  });

  it("Area admin can list areas for assignment", async () => {
    const caller = await signIn(ROLES.AREA_ADMIN, athletics.id);

    const asArea = await authed(caller.token).get("/api/user/areas");
    const asSystem = await authed(systemAdmin.token).get("/api/user/areas");

    expect(asArea.status).toBe(200);
    expect(asArea.body).toEqual([{ id: athletics.id, name: "Athletics" }]);
    expect(asSystem.status).toBe(200);
    expect(asSystem.body).toEqual([{ id: athletics.id, name: "Athletics" }]);
  });
  });

  describe("US-10.7 — Delete a user", () => {
  it("System admin deletes a user", async () => {
    const requestor = await signIn(ROLES.REQUESTOR, null, "jdoe@eagles.oc.edu");

    const response = await authed(systemAdmin.token).delete(`/api/user/users/${requestor.user.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ message: "User was deleted successfully." });
    expect(await db.user.findByPk(requestor.user.id)).toBeNull();
  });

  it("System admin cannot delete their own account", async () => {
    await signIn(ROLES.SYSTEM_ADMIN, null, "second-admin@eagles.oc.edu");

    const response = await authed(systemAdmin.token).delete(
      `/api/user/users/${systemAdmin.user.id}`
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "You cannot delete your own account." });
    expect(await db.user.findByPk(systemAdmin.user.id)).not.toBeNull();
  });

  it("Deleting a user who closed a service request clears that closer", async () => {
    const requestor = await signIn(ROLES.REQUESTOR);
    const closer = await signIn(ROLES.MAINTENANCE);
    const vehicle = await db.vehicle.create({
      category: "Van",
      make: "Ford",
      model: "Transit",
      year: 2022,
      vin: "1HGCR2F83HA123456",
      purchasedDate: "2022-01-01",
      color: "White",
      passengerCapacity: 12,
      licensePlateNumber: "OK1234",
      areaAssigned: "Athletics",
      status: "available",
    });
    const reservation = await db.reservation.create({
      requestorId: requestor.user.id,
      status: "approved",
      vehicleId: vehicle.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Tulsa",
      start: new Date("2026-11-05T08:00:00Z"),
      end: new Date("2026-11-05T14:00:00Z"),
      areaName: "Athletics",
      passengers: 3,
    });
    const serviceRequest = await db.serviceRequest.create({
      reservationId: reservation.id,
      vehicleId: vehicle.id,
      requestorId: requestor.user.id,
      request: "Check engine light on",
      status: "closed",
      closedById: closer.user.id,
    });

    const response = await authed(systemAdmin.token).delete(`/api/user/users/${closer.user.id}`);

    expect(response.status).toBe(200);
    const refreshed = await db.serviceRequest.findByPk(serviceRequest.id);
    expect(refreshed).not.toBeNull();
    expect(refreshed.closedById).toBeNull();
    expect(await db.user.findByPk(closer.user.id)).toBeNull();
    expect(await db.user.findByPk(requestor.user.id)).not.toBeNull();
  });
  });
});
