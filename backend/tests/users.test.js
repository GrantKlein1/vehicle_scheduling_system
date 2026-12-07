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
  });

  describe("US-10.4 — Restrict user maintenance to system admins", () => {
  it.each([
    ["area_admin", ROLES.AREA_ADMIN],
    ["requestor", ROLES.REQUESTOR],
    ["maintenance", ROLES.MAINTENANCE],
  ])("%s cannot list or update users", async (_label, role) => {
    const areaId = role === ROLES.AREA_ADMIN ? athletics.id : null;
    const caller = await signIn(role, areaId);

    const list = await authed(caller.token).get("/api/user/users");
    const update = await authed(caller.token)
      .put(`/api/user/users/${systemAdmin.user.id}`)
      .send({ role: ROLES.REQUESTOR });

    expect(list.status).toBe(403);
    expect(list.body).toEqual({ message: "System admin role required." });
    expect(update.status).toBe(403);
    expect(update.body).toEqual({ message: "System admin role required." });
  });

  it("Missing token returns 401", async () => {
    const response = await authed(null).get("/api/user/users");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Unauthorized! No token provided." });
  });
  });
});
