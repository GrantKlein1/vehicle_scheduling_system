/**
 * Feature 6 — Reservation Management
 * Spec: features/feature-6-reservation-management.md
 */
import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import { refreshReservationStatuses } from "../app/services/reservationQueries.js";
import {
  createArea,
  createSession,
  createUser,
  syncTestDatabase,
} from "./helpers.js";

let signInSerial = 0;

async function signIn(role, overrides = {}) {
  signInSerial += 1;
  const unique = `${role}-${signInSerial}-${Date.now()}`;
  const userOverrides = {
    role,
    email: `${unique}@eagles.oc.edu`,
    googleSub: `sub-${unique}`,
    ...overrides,
  };

  if (role === "area_admin" && !userOverrides.areaId) {
    const area = await createArea(`Area-${Date.now()}`);
    userOverrides.areaId = area.id;
  }

  const user = await createUser(userOverrides);
  const session = await createSession(user);
  return { token: session.token, user };
}

function authed(token) {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    get: (url) => request(app).get(url).set(headers),
    post: (url) => request(app).post(url).set(headers),
    put: (url) => request(app).put(url).set(headers),
    delete: (url) => request(app).delete(url).set(headers),
  };
}

async function createTestVehicle(overrides = {}) {
  const randomVin = "1HGCR2F83HA" + Math.floor(100000 + Math.random() * 900000);
  const randomPlate = "OK" + Math.floor(1000 + Math.random() * 9000);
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

async function createTestDriver(overrides = {}) {
  return db.driver.create({
    firstName: "Sam",
    lastName: "Driver",
    driverLicenseNumber: "DL" + Math.floor(100000 + Math.random() * 900000),
    driverLicenseExpDate: "2030-01-01",
    insuranceProvider: "StateFarm",
    insuranceNumber: "POL" + Math.floor(100000 + Math.random() * 900000),
    approvedDate: "2026-01-01",
    approvedCategories: "Van,Car,Truck,Golf Cart",
    status: "valid",
    ...overrides,
  });
}

describe("Feature 6 — Reservation Management", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  describe("US-6.1 — View Reservations List", () => {
    it("Requestor sees only own reservations", async () => {
      const { token: janeToken, user: jane } = await signIn("requestor", {
        fName: "Jane",
        lName: "Doe",
        email: "jane@eagles.oc.edu",
      });
      const { user: bob } = await signIn("requestor", {
        fName: "Bob",
        lName: "Smith",
        email: "bob@eagles.oc.edu",
      });
      const vehicle = await createTestVehicle();

      await db.reservation.create({
        requestorId: jane.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Jane Destination",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      await db.reservation.create({
        requestorId: bob.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Bob Destination",
        start: new Date("2026-11-03T08:00:00Z"),
        end: new Date("2026-11-03T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(janeToken).get("/vehicleScheduling/reservations");
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(1);
      expect(res.body[0].destinationName).toBe("Jane Destination");
    });

    it("Area admin sees reservations for assigned area", async () => {
      const athleticsArea = await createArea("Athletics");
      const supportArea = await createArea("Support Central");

      const { token: areaAdminToken, user: areaAdmin } = await signIn("area_admin", {
        areaId: athleticsArea.id,
      });
      const { user: reqUser } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      await db.reservation.create({
        requestorId: reqUser.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Athletics Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "pending",
      });

      await db.reservation.create({
        requestorId: reqUser.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Support Trip",
        start: new Date("2026-11-03T08:00:00Z"),
        end: new Date("2026-11-03T12:00:00Z"),
        areaName: "Support Central",
        status: "pending",
      });

      await db.reservation.create({
        requestorId: areaAdmin.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Admin Support Trip",
        start: new Date("2026-11-04T08:00:00Z"),
        end: new Date("2026-11-04T12:00:00Z"),
        areaName: "Support Central",
        status: "pending",
      });

      const res = await authed(areaAdminToken).get("/vehicleScheduling/reservations");
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(1);
      expect(res.body[0].destinationName).toBe("Athletics Trip");
    });

    it("System administrator sees all reservations", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user: reqUser1 } = await signIn("requestor");
      const { user: reqUser2 } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      await db.reservation.create({
        requestorId: reqUser1.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip 1",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "pending",
      });

      await db.reservation.create({
        requestorId: reqUser2.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip 2",
        start: new Date("2026-11-03T08:00:00Z"),
        end: new Date("2026-11-03T12:00:00Z"),
        areaName: "Support Central",
        status: "approved",
      });

      const res = await authed(sysAdminToken).get("/vehicleScheduling/reservations");
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(2);
    });
  });

  describe("US-6.2 — Submit Reservation Request", () => {
    it("Successful reservation submission", async () => {
      const { token, user } = await signIn("requestor", {
        fName: "Jane",
        lName: "Doe",
        email: "jdoe@eagles.oc.edu",
      });
      const vehicle = await createTestVehicle({ category: "Van" });
      await createTestDriver({
        firstName: "Sam",
        lastName: "Driver",
        approvedCategories: "Van,Car",
      });

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
        driverName: "Sam Driver",
        driverEmail: "sdriver@eagles.oc.edu",
        areaName: "Athletics",
        passengers: 4,
      });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
      expect(res.body.requestorId).toBe(user.id);
      expect(res.body.destinationName).toBe("Edmond High School");
      expect(res.body.vehicleName).toContain("Transit");
    });

    it("Successful reservation submission with newly entered destination", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle();
      await createTestDriver({ firstName: "Sam", lastName: "Driver" });

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Guthrie High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
        driverName: "Sam Driver",
      });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
      expect(res.body.destinationName).toBe("Guthrie High School");
    });

    it("End time before start time is rejected", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2026-11-02 12:00",
        end: "2026-11-02 08:00",
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("End time must be after start time.");
    });

    it("Start time in the past is rejected", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2020-01-01 08:00",
        end: "2020-01-01 12:00",
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Reservation start time cannot be in the past.");
    });

    it("Conflicting vehicle reservation is rejected", async () => {
      const { token: userToken, user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Existing Trip",
        start: new Date("2026-11-02 08:00"),
        end: new Date("2026-11-02 12:00"),
        status: "approved",
      });

      const res = await authed(userToken).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "New Trip",
        start: "2026-11-02 10:00",
        end: "2026-11-02 14:00",
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(
        "The requested vehicle is not available for the selected dates."
      );
    });

    it("Unapproved driver category is rejected", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle({ category: "Van" });
      await createTestDriver({
        firstName: "Alex",
        lastName: "Smith",
        approvedCategories: "Golf Cart",
      });

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
        driverName: "Alex Smith",
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Driver is not approved to drive this vehicle type.");
    });

    it("A reservation can assign more than one driver", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle({ category: "Van" });
      const sam = await createTestDriver({
        firstName: "Sam",
        lastName: "Driver",
        approvedCategories: "Van",
      });
      const alex = await createTestDriver({
        firstName: "Alex",
        lastName: "Smith",
        approvedCategories: "Van,Car",
      });

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2026-11-02 08:00",
        end: "2026-11-02 12:00",
        driverIds: [sam.id, alex.id, sam.id],
        driverEmail: "sam@eagles.oc.edu, alex@eagles.oc.edu",
      });

      expect(res.status).toBe(201);
      expect(res.body.drivers.map((driver) => driver.name)).toEqual(["Sam Driver", "Alex Smith"]);
      expect(res.body.drivers.map((driver) => driver.email)).toEqual([
        "sam@eagles.oc.edu",
        "alex@eagles.oc.edu",
      ]);
      expect(res.body.driverEmail).toBe("sam@eagles.oc.edu, alex@eagles.oc.edu");
      expect(res.body.driverName).toBe("Sam Driver, Alex Smith");

      const expired = await createTestDriver({
        firstName: "Old",
        lastName: "Expired",
        status: "expired",
        approvedCategories: "Van",
      });
      const rejected = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Edmond High School",
        start: "2026-11-03 08:00",
        end: "2026-11-03 12:00",
        driverIds: [sam.id, expired.id],
      });
      expect(rejected.status).toBe(400);
      expect(rejected.body.message).toBe("This driver is expired.");
    });
  });

  describe("US-6.3 — View Reservation Details", () => {
    it("Owner reads own reservation details", async () => {
      const { token, user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Destination Details",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(token).get(`/vehicleScheduling/reservations/${reservation.id}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(reservation.id);
      expect(res.body.destinationName).toBe("Destination Details");
    });

    it("Area admin reads reservation for their area", async () => {
      const area = await createArea("Athletics");
      const { token: areaAdminToken } = await signIn("area_admin", {
        areaId: area.id,
      });
      const { user: reqUser } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: reqUser.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Area Reservation",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "pending",
      });

      const res = await authed(areaAdminToken).get(
        `/vehicleScheduling/reservations/${reservation.id}`
      );
      expect(res.status).toBe(200);
      expect(res.body.areaName).toBe("Athletics");
    });

    it("Unauthorized caller receives 404 for reservation", async () => {
      const supportArea = await createArea("Support Central");
      const athleticsArea = await createArea("Athletics");

      const { user: jane } = await signIn("requestor");
      const { token: otherToken } = await signIn("requestor");
      const { token: athleticsAdminToken } = await signIn("area_admin", {
        areaId: athleticsArea.id,
      });
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: jane.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Secret Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Support Central",
        status: "pending",
      });

      const resOther = await authed(otherToken).get(
        `/vehicleScheduling/reservations/${reservation.id}`
      );
      expect(resOther.status).toBe(404);
      expect(resOther.body.message).toBe("Reservation not found.");

      const resAdmin = await authed(athleticsAdminToken).get(
        `/vehicleScheduling/reservations/${reservation.id}`
      );
      expect(resAdmin.status).toBe(404);
      expect(resAdmin.body.message).toBe("Reservation not found.");
    });
  });

  describe("US-6.4 — Approve Reservation", () => {
    it("System admin approves pending reservation", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(sysAdminToken).post(
        `/vehicleScheduling/reservations/${reservation.id}/approve`
      );
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("approved");
    });

    it("Area admin approves pending reservation in their area", async () => {
      const area = await createArea("Athletics");
      const { token: areaAdminToken } = await signIn("area_admin", {
        areaId: area.id,
      });
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "pending",
      });

      const res = await authed(areaAdminToken).post(
        `/vehicleScheduling/reservations/${reservation.id}/approve`
      );
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("approved");
    });

    it("Approving non-pending reservation is rejected", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "approved",
      });

      const res = await authed(sysAdminToken).post(
        `/vehicleScheduling/reservations/${reservation.id}/approve`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("This reservation cannot be approved.");
    });

    it("Requestor cannot approve reservation", async () => {
      const { token } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const res = await authed(token).post("/vehicleScheduling/reservations/10/approve");
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("Admin role required.");
    });
  });

  describe("US-6.5 — Deny Reservation", () => {
    it("Administrator denies pending reservation with reason", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(sysAdminToken)
        .post(`/vehicleScheduling/reservations/${reservation.id}/deny`)
        .send({ reason: "The van is already booked." });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("denied");
      expect(res.body.denialReason).toBe("The van is already booked.");
    });

    it("Denying without reason is rejected", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(sysAdminToken)
        .post(`/vehicleScheduling/reservations/${reservation.id}/deny`)
        .send({ reason: "   " });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("A denial reason is required.");
    });

    it("Denying non-pending reservation is rejected", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "cancelled",
      });

      const res = await authed(sysAdminToken)
        .post(`/vehicleScheduling/reservations/${reservation.id}/deny`)
        .send({ reason: "Already cancelled" });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("This reservation cannot be denied.");
    });
  });

  describe("US-6.6 — Cancel Reservation", () => {
    it("Requestor cancels own pending reservation", async () => {
      const { token, user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(token).post(
        `/vehicleScheduling/reservations/${reservation.id}/cancel`
      );
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("cancelled");
    });

    it("System admin cancels approved reservation", async () => {
      const { token: sysAdminToken } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "approved",
      });

      const res = await authed(sysAdminToken).post(
        `/vehicleScheduling/reservations/${reservation.id}/cancel`
      );
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("cancelled");
    });

    it("Cancelling already cancelled or denied reservation is rejected", async () => {
      const { token, user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "cancelled",
      });

      const res = await authed(token).post(
        `/vehicleScheduling/reservations/${reservation.id}/cancel`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("This reservation cannot be cancelled.");
    });
  });

  describe("US-6.8 — Role-Based Access Control & Ownership Isolation", () => {
    it("Unauthenticated caller receives 401", async () => {
      const res = await request(app).get("/vehicleScheduling/reservations");
      expect(res.status).toBe(401);
      expect(res.body.message).toBe("Unauthorized! No token provided.");
    });

    it("Maintenance user receives 404 for individual reservation", async () => {
      const { token: maintToken } = await signIn("maintenance");
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const res = await authed(maintToken).get(
        `/vehicleScheduling/reservations/${reservation.id}`
      );
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Reservation not found.");
    });

    it("Area admin list omits their own reservation for another area, but they can still cancel it", async () => {
      const athletics = await createArea("Athletics");
      const support = await createArea("Support Central");
      const { token: areaToken, user: areaAdmin } = await signIn("area_admin", {
        areaId: athletics.id,
      });
      const supportVehicle = await createTestVehicle({ areaAssigned: support.name });

      const createRes = await authed(areaToken).post("/vehicleScheduling/reservations").send({
        vehicleId: supportVehicle.id,
        destinationName: "Away Game",
        start: "2026-11-02T08:00:00Z",
        end: "2026-11-02T12:00:00Z",
        areaName: support.name,
      });
      expect(createRes.status).toBe(201);
      const createdId = createRes.body.id;
      expect(createRes.body.requestorId).toBe(areaAdmin.id);

      const listRes = await authed(areaToken).get("/vehicleScheduling/reservations");
      expect(listRes.status).toBe(200);
      expect(listRes.body.some((r) => r.id === createdId)).toBe(false);

      const getRes = await authed(areaToken).get(`/vehicleScheduling/reservations/${createdId}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.id).toBe(createdId);

      const approveRes = await authed(areaToken).post(
        `/vehicleScheduling/reservations/${createdId}/approve`
      );
      expect(approveRes.status).toBe(403);

      const cancelRes = await authed(areaToken).post(
        `/vehicleScheduling/reservations/${createdId}/cancel`
      );
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe("cancelled");
    });

    it("Requestor can fetch reservation dropdown options (vehicles and areas)", async () => {
      const { token: reqToken } = await signIn("requestor");
      const { token: maintToken } = await signIn("maintenance");
      const area = await createArea("Athletics");
      const vehicle = await createTestVehicle({ areaAssigned: area.name, status: "available" });
      const checkedOut = await createTestVehicle({
        areaAssigned: area.name,
        make: "Chevy",
        model: "Tahoe",
        status: "checked_out",
      });
      const inRepair = await createTestVehicle({
        areaAssigned: area.name,
        make: "Dodge",
        model: "Caravan",
        status: "in_repair",
      });
      const outOfService = await createTestVehicle({
        areaAssigned: area.name,
        make: "Toyota",
        model: "Sienna",
        status: "out_of_service",
      });

      const res = await authed(reqToken).get("/vehicleScheduling/reservations/options");
      expect(res.status).toBe(200);
      expect(res.body.vehicles.some((v) => v.id === vehicle.id)).toBe(true);
      expect(res.body.vehicles.some((v) => v.id === checkedOut.id)).toBe(true);
      expect(res.body.vehicles.some((v) => v.id === inRepair.id)).toBe(false);
      expect(res.body.vehicles.some((v) => v.id === outOfService.id)).toBe(false);
      expect(res.body.areas.some((a) => a.name === area.name)).toBe(true);

      const maintRes = await authed(maintToken).get("/vehicleScheduling/reservations/options");
      expect(maintRes.status).toBe(403);
    });

    it("Reservation options filter out vehicles booked during the requested window unless excluded", async () => {
      const { token: reqToken, user } = await signIn("requestor");
      const booked = await createTestVehicle({ make: "Ford", model: "Transit" });
      const free = await createTestVehicle({ make: "Chevy", model: "Malibu", category: "Car" });

      const existing = await db.reservation.create({
        requestorId: user.id,
        vehicleId: booked.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Norman",
        start: new Date("2026-11-10T10:00:00Z"),
        end: new Date("2026-11-10T14:00:00Z"),
        status: "approved",
      });

      const windowRes = await authed(reqToken).get(
        "/vehicleScheduling/reservations/options?start=2026-11-10T11:00:00Z&end=2026-11-10T13:00:00Z"
      );
      expect(windowRes.status).toBe(200);
      expect(windowRes.body.vehicles.map((v) => v.id)).toEqual([free.id]);

      const reassignRes = await authed(reqToken).get(
        `/vehicleScheduling/reservations/options?start=2026-11-10T11:00:00Z&end=2026-11-10T13:00:00Z&excludeReservationId=${existing.id}`
      );
      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.vehicles.map((v) => v.id).sort()).toEqual([booked.id, free.id].sort());
    });

    it("Rejects creating or reassigning a reservation with an in_repair or out_of_service vehicle", async () => {
      const { token: reqToken, user } = await signIn("requestor");
      const { token: adminToken } = await signIn("system_admin");
      const available = await createTestVehicle({ status: "available" });
      const inRepair = await createTestVehicle({ make: "Dodge", model: "Caravan", status: "in_repair" });
      const outOfService = await createTestVehicle({
        make: "Toyota",
        model: "Sienna",
        status: "out_of_service",
      });

      const createRepair = await authed(reqToken).post("/vehicleScheduling/reservations").send({
        vehicleId: inRepair.id,
        destinationName: "Tulsa",
        start: "2026-11-12T08:00:00Z",
        end: "2026-11-12T12:00:00Z",
      });
      expect(createRepair.status).toBe(400);
      expect(createRepair.body.message).toBe("This vehicle is not available for reservation.");

      const createOut = await authed(reqToken).post("/vehicleScheduling/reservations").send({
        vehicleId: outOfService.id,
        destinationName: "Tulsa",
        start: "2026-11-12T08:00:00Z",
        end: "2026-11-12T12:00:00Z",
      });
      expect(createOut.status).toBe(400);
      expect(createOut.body.message).toBe("This vehicle is not available for reservation.");

      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: available.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Tulsa",
        start: new Date("2026-11-12T08:00:00Z"),
        end: new Date("2026-11-12T12:00:00Z"),
        status: "pending",
      });

      const reassignOut = await authed(adminToken)
        .put(`/vehicleScheduling/reservations/${reservation.id}/vehicles`)
        .send({ vehicleIds: [outOfService.id] });
      expect(reassignOut.status).toBe(400);
      expect(reassignOut.body.message).toBe("This vehicle is not available for reservation.");
    });
  });

  describe("Multiple vehicles and admin reassignment", () => {
    it("Requestor can reserve more than one vehicle on a single reservation", async () => {
      const { token } = await signIn("requestor");
      const van = await createTestVehicle({ make: "Ford", model: "Transit", category: "Van" });
      const car = await createTestVehicle({
        make: "Chevy",
        model: "Malibu",
        category: "Car",
        year: 2023,
      });

      const res = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleIds: [van.id, car.id],
        destinationName: "Edmond High School",
        start: "2026-11-02T08:00:00Z",
        end: "2026-11-02T12:00:00Z",
      });

      expect(res.status).toBe(201);
      expect(res.body.vehicleId).toBe(van.id);
      expect(res.body.vehicles.map((vehicle) => vehicle.id)).toEqual([van.id, car.id]);
      expect(res.body.vehicleName).toContain("Ford Transit");
      expect(res.body.vehicleName).toContain("Chevy Malibu");

      const second = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: car.id,
        destinationName: "Guthrie High School",
        start: "2026-11-02T09:00:00Z",
        end: "2026-11-02T11:00:00Z",
      });
      expect(second.status).toBe(400);
      expect(second.body.message).toBe(
        "The requested vehicle is not available for the selected dates."
      );
    });

    it("Rejects a passenger count above the combined seat capacity", async () => {
      const { token } = await signIn("requestor");
      const van = await createTestVehicle({ passengerCapacity: 12 });
      const car = await createTestVehicle({
        make: "Chevy",
        model: "Malibu",
        year: 2023,
        category: "Car",
        passengerCapacity: 5,
      });

      const over = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleIds: [van.id, car.id],
        destinationName: "Edmond High School",
        start: "2026-11-06T08:00:00Z",
        end: "2026-11-06T12:00:00Z",
        passengers: 18,
      });
      expect(over.status).toBe(400);
      expect(over.body.message).toBe(
        "Passenger count exceeds the selected vehicles' capacity."
      );

      const within = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleIds: [van.id, car.id],
        destinationName: "Edmond High School",
        start: "2026-11-06T08:00:00Z",
        end: "2026-11-06T12:00:00Z",
        passengers: 17,
      });
      expect(within.status).toBe(201);
      expect(within.body.passengers).toBe(17);
    });

    it("System admin can change the vehicles on a pending reservation", async () => {
      const { token } = await signIn("system_admin");
      const { user } = await signIn("requestor");
      const current = await createTestVehicle();
      const replacement = await createTestVehicle({ make: "Chevy", model: "Malibu", year: 2023 });
      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: current.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Campus visit",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "pending",
      });

      const res = await authed(token)
        .put(`/vehicleScheduling/reservations/${reservation.id}/vehicles`)
        .send({ vehicleId: replacement.id });

      expect(res.status).toBe(200);
      expect(res.body.vehicleId).toBe(replacement.id);
      expect(res.body.vehicles).toEqual([
        { id: replacement.id, name: "2023 Chevy Malibu" },
      ]);
    });

    it("Area admin can change vehicles in their area and not outside it", async () => {
      const athletics = await createArea("Athletics");
      const support = await createArea("Support Central");
      const { token } = await signIn("area_admin", { areaId: athletics.id });
      const { user } = await signIn("requestor");
      const athleticsVehicle = await createTestVehicle({ areaAssigned: "Athletics" });
      const otherVehicle = await createTestVehicle({
        make: "Chevy",
        model: "Malibu",
        year: 2023,
        areaAssigned: "Athletics",
      });
      const supportVehicle = await createTestVehicle({ areaAssigned: "Support Central" });

      const ownArea = await db.reservation.create({
        requestorId: user.id,
        vehicleId: athleticsVehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Home game",
        start: new Date("2026-11-04T08:00:00Z"),
        end: new Date("2026-11-04T12:00:00Z"),
        areaName: "Athletics",
        status: "approved",
      });
      const otherArea = await db.reservation.create({
        requestorId: user.id,
        vehicleId: supportVehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Away game",
        start: new Date("2026-11-05T08:00:00Z"),
        end: new Date("2026-11-05T12:00:00Z"),
        areaName: "Support Central",
        status: "pending",
      });

      const changed = await authed(token)
        .put(`/vehicleScheduling/reservations/${ownArea.id}/vehicles`)
        .send({ vehicleIds: [otherVehicle.id] });
      expect(changed.status).toBe(200);
      expect(changed.body.vehicleId).toBe(otherVehicle.id);

      const denied = await authed(token)
        .put(`/vehicleScheduling/reservations/${otherArea.id}/vehicles`)
        .send({ vehicleIds: [athleticsVehicle.id] });
      expect(denied.status).toBe(403);
      expect(denied.body.message).toBe("Area admin access restricted.");
    });

    it("Requestor cannot change vehicles, and a denied reservation stays fixed", async () => {
      const { token, user } = await signIn("requestor");
      const { token: adminToken } = await signIn("system_admin");
      const vehicle = await createTestVehicle();
      const other = await createTestVehicle({ make: "Chevy", model: "Malibu", year: 2023 });
      const reservation = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Campus visit",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "pending",
      });

      const requestorChange = await authed(token)
        .put(`/vehicleScheduling/reservations/${reservation.id}/vehicles`)
        .send({ vehicleId: other.id });
      expect(requestorChange.status).toBe(403);
      expect(requestorChange.body.message).toBe("Admin role required.");

      reservation.status = "denied";
      await reservation.save();

      const adminChange = await authed(adminToken)
        .put(`/vehicleScheduling/reservations/${reservation.id}/vehicles`)
        .send({ vehicleId: other.id });
      expect(adminChange.status).toBe(400);
      expect(adminChange.body.message).toBe("This reservation's vehicles cannot be changed.");
    });
  });

  describe("In Progress and Completed reservation statuses", () => {
    it("Cannot cancel or reassign vehicles on an in_progress or completed reservation", async () => {
      const { token: sysToken } = await signIn("system_admin");
      const { token: reqToken, user: requestor } = await signIn("requestor");
      const vehicle = await createTestVehicle();
      const otherVehicle = await createTestVehicle({ make: "Chevy", model: "Malibu", year: 2023 });

      const inProgress = await db.reservation.create({
        requestorId: requestor.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Field Trip",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        areaName: "Athletics",
        status: "in_progress",
      });

      const completed = await db.reservation.create({
        requestorId: requestor.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Past Trip",
        start: new Date("2026-11-01T08:00:00Z"),
        end: new Date("2026-11-01T12:00:00Z"),
        areaName: "Athletics",
        status: "completed",
      });

      const cancelInProgress = await authed(reqToken).post(
        `/vehicleScheduling/reservations/${inProgress.id}/cancel`
      );
      expect(cancelInProgress.status).toBe(400);
      expect(cancelInProgress.body.message).toBe("This reservation cannot be cancelled.");

      const cancelCompleted = await authed(sysToken).post(
        `/vehicleScheduling/reservations/${completed.id}/cancel`
      );
      expect(cancelCompleted.status).toBe(400);
      expect(cancelCompleted.body.message).toBe("This reservation cannot be cancelled.");

      const reassignInProgress = await authed(sysToken)
        .put(`/vehicleScheduling/reservations/${inProgress.id}/vehicles`)
        .send({ vehicleId: otherVehicle.id });
      expect(reassignInProgress.status).toBe(400);
      expect(reassignInProgress.body.message).toBe("This reservation's vehicles cannot be changed.");

      const reassignCompleted = await authed(sysToken)
        .put(`/vehicleScheduling/reservations/${completed.id}/vehicles`)
        .send({ vehicleId: otherVehicle.id });
      expect(reassignCompleted.status).toBe(400);
      expect(reassignCompleted.body.message).toBe("This reservation's vehicles cannot be changed.");
    });

    it("In-progress reservations block vehicle availability, while completed reservations do not", async () => {
      const { token, user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const inProgress = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Active Trip",
        start: new Date("2026-11-05T08:00:00Z"),
        end: new Date("2026-11-05T12:00:00Z"),
        status: "in_progress",
      });

      const blocked = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "Overlap Trip",
        start: "2026-11-05T09:00:00Z",
        end: "2026-11-05T11:00:00Z",
      });
      expect(blocked.status).toBe(400);
      expect(blocked.body.message).toBe(
        "The requested vehicle is not available for the selected dates."
      );

      await inProgress.update({ status: "completed" });

      const allowed = await authed(token).post("/vehicleScheduling/reservations").send({
        vehicleId: vehicle.id,
        destinationName: "After Completion",
        start: "2026-11-05T09:00:00Z",
        end: "2026-11-05T11:00:00Z",
      });
      expect(allowed.status).toBe(201);
      expect(allowed.body.status).toBe("pending");
    });

    it("refreshReservationStatuses advances approved reservations and cancels pending reservations whose start has passed", async () => {
      const { user } = await signIn("requestor");
      const vehicle = await createTestVehicle();

      const approvedActive = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Now Active",
        start: new Date("2026-11-02T08:00:00Z"),
        end: new Date("2026-11-02T12:00:00Z"),
        status: "approved",
      });
      const approvedPast = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Already Ended",
        start: new Date("2026-11-01T08:00:00Z"),
        end: new Date("2026-11-01T12:00:00Z"),
        status: "approved",
      });
      const pendingPast = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Still Pending",
        start: new Date("2026-11-01T08:00:00Z"),
        end: new Date("2026-11-01T12:00:00Z"),
        status: "pending",
      });
      const pendingFuture = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Still Upcoming",
        start: new Date("2026-11-05T08:00:00Z"),
        end: new Date("2026-11-05T12:00:00Z"),
        status: "pending",
      });
      const deniedPast = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Denied Past",
        start: new Date("2026-11-01T08:00:00Z"),
        end: new Date("2026-11-01T12:00:00Z"),
        status: "denied",
      });
      const cancelledPast = await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Cancelled Past",
        start: new Date("2026-11-01T08:00:00Z"),
        end: new Date("2026-11-01T12:00:00Z"),
        status: "cancelled",
      });

      await refreshReservationStatuses(new Date("2026-11-02T10:00:00Z"));
      expect((await db.reservation.findByPk(approvedActive.id)).status).toBe("in_progress");
      expect((await db.reservation.findByPk(approvedPast.id)).status).toBe("completed");
      expect((await db.reservation.findByPk(pendingPast.id)).status).toBe("cancelled");
      expect((await db.reservation.findByPk(pendingFuture.id)).status).toBe("pending");
      expect((await db.reservation.findByPk(deniedPast.id)).status).toBe("denied");
      expect((await db.reservation.findByPk(cancelledPast.id)).status).toBe("cancelled");

      await refreshReservationStatuses(new Date("2026-11-02T13:00:00Z"));
      expect((await db.reservation.findByPk(approvedActive.id)).status).toBe("completed");
      expect((await db.reservation.findByPk(pendingPast.id)).status).toBe("cancelled");
      expect((await db.reservation.findByPk(pendingFuture.id)).status).toBe("pending");
    });
  });
});
