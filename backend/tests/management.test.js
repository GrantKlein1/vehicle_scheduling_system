import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import { createArea, createSession, createUser, syncTestDatabase } from "./helpers.js";

let serial = 0;

async function signIn(role, overrides = {}) {
  serial += 1;
  const tag = `${role}-${serial}-${Date.now()}`;
  const user = await createUser({
    role,
    email: `${tag}@eagles.oc.edu`,
    googleSub: `sub-${tag}`,
    ...overrides,
  });
  const session = await createSession(user);
  return { token: session.token, user };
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

async function createServiceRequestForVehicle(requestor, vehicle, overrides = {}) {
  const reservation = await db.reservation.create({
    requestorId: requestor.id,
    status: "approved",
    vehicleId: vehicle.id,
    vehicleName: `${vehicle.year} ${vehicle.make} ${vehicle.model}`,
    destinationName: "Tulsa",
    start: new Date("2026-11-05T08:00:00Z"),
    end: new Date("2026-11-05T14:00:00Z"),
    areaName: vehicle.areaAssigned,
    passengers: 3,
  });
  return db.serviceRequest.create({
    reservationId: reservation.id,
    vehicleId: vehicle.id,
    requestorId: requestor.id,
    request: "Check engine light on",
    details: "Came on during highway drive.",
    ...overrides,
  });
}

describe("Management maintenance & service requests API", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  it("Maintenance user and system admin see all vehicles and servicing flags across areas", async () => {
    const requestor = await signIn("requestor");
    const maint = await signIn("maintenance");
    const sysAdmin = await signIn("system_admin");

    const athleticsVan = await createTestVehicle({
      make: "Ford",
      model: "Transit",
      areaAssigned: "Athletics",
      status: "available",
    });
    const supportTruck = await createTestVehicle({
      category: "Truck",
      make: "Chevy",
      model: "Silverado",
      areaAssigned: "Support Central",
      status: "in_repair",
    });
    const healthyCar = await createTestVehicle({
      category: "Car",
      make: "Toyota",
      model: "Camry",
      areaAssigned: "Maintenance",
      status: "available",
    });

    await createServiceRequestForVehicle(requestor.user, athleticsVan);

    const maintRes = await request(app)
      .get("/api/management/maintenance")
      .set("Authorization", `Bearer ${maint.token}`);

    expect(maintRes.status).toBe(200);
    expect(maintRes.body.vehicles).toHaveLength(3);
    const byId = new Map(maintRes.body.vehicles.map((v) => [v.id, v]));
    expect(byId.get(athleticsVan.id).needsServicing).toBe(true);
    expect(byId.get(athleticsVan.id).openServiceRequestCount).toBe(1);
    expect(byId.get(supportTruck.id).needsServicing).toBe(true);
    expect(byId.get(healthyCar.id).needsServicing).toBe(false);

    const sysRes = await request(app)
      .get("/api/management/maintenance")
      .set("Authorization", `Bearer ${sysAdmin.token}`);
    expect(sysRes.status).toBe(200);
    expect(sysRes.body.vehicles).toHaveLength(3);
  });

  it("Area admin only sees vehicles assigned to their area", async () => {
    const athletics = await createArea("Athletics");
    await createArea("Support Central");
    const requestor = await signIn("requestor");
    const areaAdmin = await signIn("area_admin", { areaId: athletics.id });

    const athleticsVan = await createTestVehicle({ areaAssigned: "Athletics" });
    const supportVan = await createTestVehicle({ areaAssigned: "Support Central" });
    await createServiceRequestForVehicle(requestor.user, athleticsVan);
    await createServiceRequestForVehicle(requestor.user, supportVan);

    const res = await request(app)
      .get("/api/management/maintenance")
      .set("Authorization", `Bearer ${areaAdmin.token}`);

    expect(res.status).toBe(200);
    expect(res.body.vehicles).toHaveLength(1);
    expect(res.body.vehicles[0].id).toBe(athleticsVan.id);
  });

  it("Requestor is blocked from maintenance endpoints", async () => {
    const requestor = await signIn("requestor");
    const res = await request(app)
      .get("/api/management/maintenance")
      .set("Authorization", `Bearer ${requestor.token}`);
    expect(res.status).toBe(403);
  });

  it("Maintenance can add notes, close a request, update vehicle status, and log service", async () => {
    const requestor = await signIn("requestor");
    const maint = await signIn("maintenance");
    const van = await createTestVehicle({ status: "in_repair" });
    const sr = await createServiceRequestForVehicle(requestor.user, van);

    const noteRes = await request(app)
      .patch(`/api/management/service-requests/${sr.id}`)
      .set("Authorization", `Bearer ${maint.token}`)
      .send({ notes: "Ordered replacement O2 sensor." });

    expect(noteRes.status).toBe(200);
    expect(noteRes.body.status).toBe("open");
    expect(noteRes.body.notes).toBe("Ordered replacement O2 sensor.");

    const closeRes = await request(app)
      .patch(`/api/management/service-requests/${sr.id}`)
      .set("Authorization", `Bearer ${maint.token}`)
      .send({
        status: "closed",
        notes: "Replaced O2 sensor and cleared codes.",
        vehicleStatus: "available",
        serviceLog: {
          entryDate: "2026-11-06",
          servicePerformed: "O2 Sensor Replacement",
          comments: "Cleared check engine light.",
        },
      });

    expect(closeRes.status).toBe(200);
    expect(closeRes.body.status).toBe("closed");
    expect(closeRes.body.closedAt).toBeTruthy();
    expect(closeRes.body.closedById).toBe(maint.user.id);
    expect(closeRes.body.vehicle.status).toBe("available");

    const logs = await db.serviceLog.findAll({ where: { vehicleId: van.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0].servicePerformed).toBe("O2 Sensor Replacement");
  });

  it("Area admin cannot modify service requests or vehicle status outside their area", async () => {
    const athletics = await createArea("Athletics");
    await createArea("Support Central");
    const requestor = await signIn("requestor");
    const areaAdmin = await signIn("area_admin", { areaId: athletics.id });
    const supportVan = await createTestVehicle({ areaAssigned: "Support Central" });
    const sr = await createServiceRequestForVehicle(requestor.user, supportVan);

    const srRes = await request(app)
      .patch(`/api/management/service-requests/${sr.id}`)
      .set("Authorization", `Bearer ${areaAdmin.token}`)
      .send({ status: "closed" });
    expect(srRes.status).toBe(403);

    const statusRes = await request(app)
      .patch(`/api/vehicle/vehicles/${supportVan.id}/status`)
      .set("Authorization", `Bearer ${areaAdmin.token}`)
      .send({ status: "in_repair" });
    expect(statusRes.status).toBe(403);
  });

  it("Maintenance can update vehicle status via PATCH /api/vehicle/vehicles/:vehicleId/status", async () => {
    const maint = await signIn("maintenance");
    const van = await createTestVehicle({ status: "available" });

    const res = await request(app)
      .patch(`/api/vehicle/vehicles/${van.id}/status`)
      .set("Authorization", `Bearer ${maint.token}`)
      .send({ status: "in_repair" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("in_repair");
  });
});
