import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import { createSession, createUser, syncTestDatabase } from "./helpers.js";

let signInSerial = 0;

async function signIn(role, overrides = {}) {
  signInSerial += 1;
  const unique = `${role}-${signInSerial}-${Date.now()}`;
  const user = await createUser({
    role,
    email: `${unique}@eagles.oc.edu`,
    googleSub: `sub-${unique}`,
    ...overrides,
  });
  const session = await createSession(user);
  return { token: session.token, user };
}

async function createTestVehicle(overrides = {}) {
  const randomVin = `1HGCR2F83HA${Math.floor(100000 + Math.random() * 900000)}`;
  const randomPlate = `OK${Math.floor(1000 + Math.random() * 9000)}`;
  return db.vehicle.create({
    category: "Van",
    make: "Ford",
    model: "Transit",
    year: 2022,
    vin: randomVin,
    purchasedDate: "2022-01-01",
    color: "White",
    passengerCapacity: 12,
    licensePlateNumber: randomPlate,
    licensePlateExpirationMonth: 6,
    areaAssigned: "Athletics",
    status: "available",
    ...overrides,
  });
}

async function createReservation(user, vehicle, overrides = {}) {
  return db.reservation.create({
    requestorId: user.id,
    status: "approved",
    vehicleId: vehicle.id,
    vehicleName: "2022 Ford Transit",
    destinationName: "Edmond High School",
    start: new Date("2026-11-02T08:00:00Z"),
    end: new Date("2026-11-02T12:00:00Z"),
    areaName: "Athletics",
    passengers: 2,
    ...overrides,
  });
}

describe("Reservation service requests", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  it("stores a request for one vehicle on an approved reservation", async () => {
    const { token, user } = await signIn("requestor");
    const van = await createTestVehicle();
    const car = await createTestVehicle({ make: "Chevy", model: "Malibu", year: 2023, category: "Car" });
    const reservation = await createReservation(user, van);
    await db.reservationVehicle.bulkCreate([
      { reservationId: reservation.id, vehicleId: van.id, vehicleName: "2022 Ford Transit" },
      { reservationId: reservation.id, vehicleId: car.id, vehicleName: "2023 Chevy Malibu" },
    ]);

    const res = await request(app)
      .post(`/vehicleScheduling/reservations/${reservation.id}/service-requests`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        vehicleId: car.id,
        request: "Check engine light on",
        details: "It came on after the highway.",
      });

    expect(res.status).toBe(201);
    expect(res.body.vehicleId).toBe(car.id);
    expect(res.body.request).toBe("Check engine light on");
    expect(res.body.details).toBe("It came on after the highway.");
    expect(res.body.requestorId).toBe(user.id);

    const stored = await db.serviceRequest.findByPk(res.body.id);
    expect(stored.reservationId).toBe(reservation.id);
    expect(stored.request).toBe("Check engine light on");
  });

  it("accepts a custom request and blank additional information", async () => {
    const { token, user } = await signIn("requestor");
    const vehicle = await createTestVehicle();
    const reservation = await createReservation(user, vehicle);

    const res = await request(app)
      .post(`/vehicleScheduling/reservations/${reservation.id}/service-requests`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        vehicleId: vehicle.id,
        request: "  Sliding door sticks  ",
        details: "   ",
      });

    expect(res.status).toBe(201);
    expect(res.body.request).toBe("Sliding door sticks");
    expect(res.body.details).toBeNull();
  });

  it("rejects a pending reservation, another user, and a vehicle that is not on the trip", async () => {
    const owner = await signIn("requestor");
    const other = await signIn("requestor");
    const admin = await signIn("system_admin");
    const vehicle = await createTestVehicle();
    const otherVehicle = await createTestVehicle({ make: "Chevy", model: "Malibu", year: 2023 });
    const approved = await createReservation(owner.user, vehicle);
    const pending = await createReservation(owner.user, vehicle, { status: "pending" });

    const pendingRes = await request(app)
      .post(`/vehicleScheduling/reservations/${pending.id}/service-requests`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ vehicleId: vehicle.id, request: "Flat tire" });
    expect(pendingRes.status).toBe(400);

    const otherRes = await request(app)
      .post(`/vehicleScheduling/reservations/${approved.id}/service-requests`)
      .set("Authorization", `Bearer ${other.token}`)
      .send({ vehicleId: vehicle.id, request: "Flat tire" });
    expect(otherRes.status).toBe(404);

    const adminRes = await request(app)
      .post(`/vehicleScheduling/reservations/${approved.id}/service-requests`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ vehicleId: vehicle.id, request: "Flat tire" });
    expect(adminRes.status).toBe(404);

    const wrongVehicle = await request(app)
      .post(`/vehicleScheduling/reservations/${approved.id}/service-requests`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ vehicleId: otherVehicle.id, request: "Flat tire" });
    expect(wrongVehicle.status).toBe(400);

    expect(await db.serviceRequest.count()).toBe(0);
  });

  it("allows an admin who made the reservation to create a service request", async () => {
    const admin = await signIn("system_admin");
    const vehicle = await createTestVehicle();
    const reservation = await createReservation(admin.user, vehicle, { status: "approved" });

    const res = await request(app)
      .post(`/vehicleScheduling/reservations/${reservation.id}/service-requests`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ vehicleId: vehicle.id, request: "Brake noise or vibration" });

    expect(res.status).toBe(201);
    expect(res.body.requestorId).toBe(admin.user.id);
    expect(res.body.request).toBe("Brake noise or vibration");
  });

  it("accepts service requests for in_progress and completed reservations", async () => {
    const { token, user } = await signIn("requestor");
    const vehicle = await createTestVehicle();
    const inProgress = await createReservation(user, vehicle, { status: "in_progress" });
    const completed = await createReservation(user, vehicle, { status: "completed" });

    const resInProgress = await request(app)
      .post(`/vehicleScheduling/reservations/${inProgress.id}/service-requests`)
      .set("Authorization", `Bearer ${token}`)
      .send({ vehicleId: vehicle.id, request: "Low tire pressure" });
    expect(resInProgress.status).toBe(201);

    const resCompleted = await request(app)
      .post(`/vehicleScheduling/reservations/${completed.id}/service-requests`)
      .set("Authorization", `Bearer ${token}`)
      .send({ vehicleId: vehicle.id, request: "Oil change needed" });
    expect(resCompleted.status).toBe(201);
  });
});
