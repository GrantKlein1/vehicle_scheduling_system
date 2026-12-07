import jwt from "jsonwebtoken";
import request from "supertest";
import db from "../app/models/index.js";
import authConfig from "../app/config/auth.config.js";
import { createArea, syncTestDatabase } from "./helpers.js";

const { default: app } = await import("../server.js");

async function createUserAndToken({ email, role, areaId = null }) {
  const user = await db.user.create({
    fName: "Test",
    lName: "User",
    email,
    googleSub: `sub-${role}-${Date.now()}-${Math.random()}`,
    role,
    areaId,
  });

  const token = jwt.sign({ id: user.id }, authConfig.secret, {
    expiresIn: "1h",
  });

  await db.session.create({
    token,
    email: user.email,
    expirationDate: new Date(Date.now() + 60 * 60 * 1000),
    userId: user.id,
  });

  return { user, token };
}

async function createTestVehicle(overrides = {}) {
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return db.vehicle.create({
    category: "Van",
    make: "Ford",
    model: "Transit",
    year: 2022,
    vin: `1HGCR2F83HA${suffix}`,
    purchasedDate: "2022-01-01",
    color: "White",
    passengerCapacity: 12,
    licensePlateNumber: `OK${String(suffix).slice(0, 4)}`,
    licensePlateExpirationMonth: 6,
    areaAssigned: "Athletics",
    status: "available",
    ...overrides,
  });
}

describe("Feature 8 — Management Schedule API", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  it("System admin accesses management schedule with soonest-to-latest pending and calendar reservations", async () => {
    const { user: requestor } = await createUserAndToken({
      email: "req@eagles.oc.edu",
      role: "requestor",
    });
    const { token } = await createUserAndToken({
      email: "admin-test@eagles.oc.edu",
      role: "admin",
    });
    const athleticsVan = await createTestVehicle({ areaAssigned: "Athletics" });
    const maintTruck = await createTestVehicle({
      category: "Truck",
      make: "Ford",
      model: "F-150",
      areaAssigned: "Maintenance",
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "pending",
      vehicleId: maintTruck.id,
      vehicleName: "2022 Ford F-150",
      destinationName: "Later Trip",
      start: new Date("2026-12-15T10:00:00Z"),
      end: new Date("2026-12-15T14:00:00Z"),
      areaName: "Maintenance",
      passengers: 1,
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "pending",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Sooner Trip",
      start: new Date("2026-12-10T09:00:00Z"),
      end: new Date("2026-12-10T12:00:00Z"),
      areaName: "Athletics",
      passengers: 4,
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "approved",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Approved Trip",
      start: new Date("2026-12-11T09:00:00Z"),
      end: new Date("2026-12-11T12:00:00Z"),
      areaName: "Athletics",
      passengers: 3,
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "in_progress",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Active Trip",
      start: new Date("2026-12-12T08:00:00Z"),
      end: new Date("2026-12-12T10:00:00Z"),
      areaName: "Athletics",
      passengers: 2,
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "completed",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Completed Trip",
      start: new Date("2026-12-13T08:00:00Z"),
      end: new Date("2026-12-13T10:00:00Z"),
      areaName: "Athletics",
      passengers: 2,
    });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "denied",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Denied Trip",
      start: new Date("2026-12-12T09:00:00Z"),
      end: new Date("2026-12-12T12:00:00Z"),
      areaName: "Athletics",
      denialReason: "Unavailable",
      passengers: 2,
    });

    const res = await request(app)
      .get("/vehicle-t4/admin/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.schedules)).toBe(true);
    expect(res.body.pendingReservations.map((r) => r.destinationName)).toEqual([
      "Sooner Trip",
      "Later Trip",
    ]);
    expect(res.body.calendarReservations.map((r) => r.destinationName)).toEqual([
      "Sooner Trip",
      "Approved Trip",
      "Active Trip",
      "Completed Trip",
      "Later Trip",
    ]);
  });

  it("Area admin only receives pending and calendar reservations for their area", async () => {
    const athletics = await createArea("Athletics");
    await createArea("Support Central");
    const { user: requestor } = await createUserAndToken({
      email: "req-area@eagles.oc.edu",
      role: "requestor",
    });
    const { token } = await createUserAndToken({
      email: "area-admin@eagles.oc.edu",
      role: "area_admin",
      areaId: athletics.id,
    });
    const athleticsVan = await createTestVehicle({ areaAssigned: "Athletics" });
    const supportVan = await createTestVehicle({ areaAssigned: "Support Central" });

    await db.reservation.create({
      requestorId: requestor.id,
      status: "pending",
      vehicleId: athleticsVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Athletics Pending",
      start: new Date("2026-12-10T09:00:00Z"),
      end: new Date("2026-12-10T12:00:00Z"),
      areaName: "Athletics",
      passengers: 2,
    });
    await db.reservation.create({
      requestorId: requestor.id,
      status: "pending",
      vehicleId: supportVan.id,
      vehicleName: "2022 Ford Transit",
      destinationName: "Support Pending",
      start: new Date("2026-12-10T09:00:00Z"),
      end: new Date("2026-12-10T12:00:00Z"),
      areaName: "Support Central",
      passengers: 2,
    });

    const res = await request(app)
      .get("/api/management/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.pendingReservations).toHaveLength(1);
    expect(res.body.pendingReservations[0].destinationName).toBe("Athletics Pending");
    expect(res.body.vehicles.every((v) => v.areaAssigned === "Athletics")).toBe(true);
  });

  it("Requestor is blocked from the admin schedule endpoint", async () => {
    const { token } = await createUserAndToken({
      email: "requestor-test@eagles.oc.edu",
      role: "requestor",
    });

    const res = await request(app)
      .get("/vehicle-t4/admin/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it("Maintenance is blocked from the admin schedule endpoint", async () => {
    const { token } = await createUserAndToken({
      email: "maint-test@eagles.oc.edu",
      role: "maintenance",
    });

    const res = await request(app)
      .get("/vehicle-t4/admin/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it("Unauthenticated user receives 401", async () => {
    const res = await request(app).get("/vehicle-t4/admin/schedule");
    expect(res.status).toBe(401);
  });
});
