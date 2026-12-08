/**
 * Feature 9 — AI Assistant desk brief
 */
import { jest } from "@jest/globals";
import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import logger from "../app/config/logger.js";
import { resetAssistantRateLimit } from "../app/assistant/rateLimit.js";
import { createArea, createSession, createUser, syncTestDatabase } from "./helpers.js";

async function signIn(role, overrides = {}) {
  const userOverrides = {
    role,
    fName: "Jane",
    lName: "Doe",
    email: `${role}-${Date.now()}-${Math.random()}@eagles.oc.edu`,
    googleSub: `sub-${role}-${Date.now()}-${Math.random()}`,
    ...overrides,
  };
  if (role === "area_admin" && !userOverrides.areaId) {
    const area = await createArea(`Area-${Date.now()}-${Math.random()}`);
    userOverrides.areaId = area.id;
  }
  const user = await createUser(userOverrides);
  const session = await createSession(user);
  return { token: session.token, user };
}

function postBrief(token) {
  const req = request(app).post("/api/assistant/brief");
  if (token) {
    req.set("Authorization", `Bearer ${token}`);
  }
  return req.send({});
}

async function createVehicle(overrides = {}) {
  return db.vehicle.create({
    category: "Van",
    make: "Ford",
    model: "Transit",
    year: 2020,
    vin: `1HGCR2F83HA${Math.floor(100000 + Math.random() * 900000)}`,
    purchasedDate: "2022-01-01",
    color: "White",
    passengerCapacity: 8,
    licensePlateNumber: `OK${Math.floor(1000 + Math.random() * 9000)}`,
    licensePlateExpirationMonth: 6,
    areaAssigned: "Athletics",
    status: "available",
    ...overrides,
  });
}

async function createReservation(owner, vehicle, overrides = {}) {
  return db.reservation.create({
    requestorId: owner.id,
    vehicleId: vehicle.id,
    vehicleName: "2020 Ford Transit",
    destinationName: "Edmond High School",
    start: new Date("2026-11-20T14:00:00.000Z"),
    end: new Date("2026-11-20T18:00:00.000Z"),
    areaName: "Athletics",
    status: "pending",
    passengers: 1,
    ...overrides,
  });
}

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

describe("Feature 9 — Assistant desk brief", () => {
  beforeEach(async () => {
    resetAssistantRateLimit();
    await syncTestDatabase();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    const res = await postBrief(null);
    expect(res.status).toBe(401);
  });

  it("requestor sees only their pending count and upcoming trip", async () => {
    const vehicle = await createVehicle();
    const { user: jane, token: janeToken } = await signIn("requestor", { fName: "Jane" });
    const { user: bob } = await signIn("requestor", { fName: "Bob" });

    await createReservation(jane, vehicle, {
      status: "pending",
      start: new Date("2026-11-20T10:00:00.000Z"),
      end: new Date("2026-11-20T12:00:00.000Z"),
    });
    const janeUpcoming = await createReservation(jane, vehicle, {
      status: "approved",
      destinationName: "Jane Trip",
      start: hoursFromNow(2),
      end: hoursFromNow(4),
    });
    await createReservation(bob, vehicle, {
      status: "pending",
      destinationName: "Bob Trip",
      start: hoursFromNow(2),
      end: hoursFromNow(4),
    });

    const res = await postBrief(janeToken);
    expect(res.status).toBe(200);
    expect(res.body.pendingCount).toBe(1);
    expect(res.body.upcoming).toHaveLength(1);
    expect(res.body.upcoming[0].id).toBe(janeUpcoming.id);
    expect(res.body.upcoming[0].destinationName).toBe("Jane Trip");
    expect(res.body.upcoming[0]).toEqual({
      id: janeUpcoming.id,
      vehicleName: "2020 Ford Transit",
      destinationName: "Jane Trip",
      start: janeUpcoming.start.toISOString(),
    });
    expect(res.body.upcoming.some((row) => row.destinationName === "Bob Trip")).toBe(false);
    expect(res.body.repair).toBeUndefined();
  });

  it("upcoming desk trips omit denied and cancelled reservations", async () => {
    const vehicle = await createVehicle();
    const { user: jane, token } = await signIn("requestor");
    const approved = await createReservation(jane, vehicle, {
      status: "approved",
      destinationName: "Still On",
      start: hoursFromNow(2),
      end: hoursFromNow(4),
    });
    await createReservation(jane, vehicle, {
      status: "denied",
      destinationName: "Turned Down",
      start: hoursFromNow(3),
      end: hoursFromNow(5),
    });
    await createReservation(jane, vehicle, {
      status: "cancelled",
      destinationName: "Called Off",
      start: hoursFromNow(1),
      end: hoursFromNow(2),
    });

    const res = await postBrief(token);
    expect(res.status).toBe(200);
    expect(res.body.upcoming.map((row) => row.id)).toEqual([approved.id]);
    expect(res.body.upcoming.some((row) => row.destinationName === "Turned Down")).toBe(false);
    expect(res.body.upcoming.some((row) => row.destinationName === "Called Off")).toBe(false);
  });

  it("area admin sees only reservations in their area", async () => {
    const athletics = await createArea("Athletics");
    await createArea("Support Central");
    const { user: admin, token } = await signIn("area_admin", { areaId: athletics.id });
    const { user: owner } = await signIn("requestor");
    const vehicle = await createVehicle();

    await createReservation(owner, vehicle, {
      areaName: "Athletics",
      status: "pending",
      destinationName: "Athletics trip",
      start: hoursFromNow(3),
      end: hoursFromNow(5),
    });
    await createReservation(owner, vehicle, {
      areaName: "Support Central",
      status: "pending",
      destinationName: "Central trip",
      start: hoursFromNow(3),
      end: hoursFromNow(5),
    });

    const res = await postBrief(token);
    expect(res.status).toBe(200);
    expect(res.body.upcoming).toHaveLength(1);
    expect(res.body.upcoming[0].destinationName).toBe("Athletics trip");
    expect(res.body.upcoming.some((row) => row.destinationName === "Central trip")).toBe(false);
    expect(admin.areaId).toBe(athletics.id);
  });

  it("maintenance body has repair list without reservation fields or available vehicles", async () => {
    const info = jest.spyOn(logger, "info").mockImplementation(() => {});
    const { token } = await signIn("maintenance");

    await createVehicle({ status: "in_repair", make: "Honda", model: "Odyssey", year: 2019 });
    await createVehicle({ status: "out_of_service", make: "Toyota", model: "Sienna", year: 2018 });
    await createVehicle({ status: "available", make: "Chevrolet", model: "Express", year: 2021 });

    const res = await postBrief(token);
    expect(res.status).toBe(200);
    expect(res.body.repair).toHaveLength(2);
    expect(res.body.pendingCount).toBeUndefined();
    expect(res.body.upcoming).toBeUndefined();
    const names = res.body.repair.map((row) => row.name);
    expect(names).toContain("2019 Honda Odyssey");
    expect(names).toContain("2018 Toyota Sienna");
    expect(names.some((name) => name.includes("Chevrolet"))).toBe(false);
    for (const row of res.body.repair) {
      expect(row).toEqual({
        name: expect.any(String),
        status: expect.stringMatching(/^(in_repair|out_of_service)$/),
      });
    }

    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^assistant brief userId=\d+ role=maintenance status=200$/));
    expect(res.body.openServiceRequestCount).toBe(0);
  });
});