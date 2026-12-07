/**
 * Feature 9 — AI Assistant
 * Spec: features/feature-9-ai-assistant.md
 */
import crypto from "crypto";
import { jest } from "@jest/globals";
import request from "supertest";
import app from "../server.js";
import { signToolToken } from "../app/assistant/delegation.js";
import { resetAssistantRateLimit } from "../app/assistant/rateLimit.js";
import db from "../app/models/index.js";
import { createArea, createSession, createUser, insertLegacyAdmin, syncTestDatabase } from "./helpers.js";

const ENV_KEYS = ["ASSISTANT_ENABLED", "ASSISTANT_URL", "ASSISTANT_SHARED_SECRET"];
const SECRET = "test-shared-secret";
const UPSTREAM = "https://assistant.example.test/";

const MANIFEST = {
  requestor: [
    "list_reservations",
    "get_reservation",
    "check_vehicle_availability",
    "explain_vehicle_block",
    "list_drivers",
    "list_destinations",
    "list_reservation_emails",
    "draft_reservation",
  ],
  area_admin: [
    "list_reservations",
    "get_reservation",
    "check_vehicle_availability",
    "explain_vehicle_block",
    "list_vehicles",
    "get_vehicle",
    "list_service_requests",
    "list_drivers",
    "list_destinations",
    "list_reservation_emails",
    "draft_reservation",
  ],
  maintenance: [
    "list_vehicles",
    "get_vehicle",
    "list_service_requests",
    "list_drivers",
    "list_destinations",
  ],
  system_admin: [
    "list_reservations",
    "get_reservation",
    "check_vehicle_availability",
    "explain_vehicle_block",
    "list_vehicles",
    "get_vehicle",
    "list_service_requests",
    "list_drivers",
    "list_destinations",
    "list_areas",
    "list_reservation_emails",
    "draft_reservation",
  ],
};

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

function enableAssistant() {
  process.env.ASSISTANT_ENABLED = "true";
  process.env.ASSISTANT_URL = UPSTREAM;
  process.env.ASSISTANT_SHARED_SECRET = SECRET;
}

function postChat(token, messages) {
  const req = request(app).post("/api/assistant/chat");
  if (token) {
    req.set("Authorization", `Bearer ${token}`);
  }
  return req.send({ messages });
}

function mockFetch(payload = { reply: "Noted.", draft: null }) {
  const calls = [];
  const spy = jest.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => payload,
    };
  });
  return { spy, calls };
}

describe("Feature 9 — AI Assistant", () => {
  let savedEnv;

  beforeEach(async () => {
    savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    resetAssistantRateLimit();
    await syncTestDatabase();
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    jest.restoreAllMocks();
  });

  describe("US-9.7", () => {
    it("Assistant disabled returns 503", async () => {
      process.env.ASSISTANT_ENABLED = "false";
      process.env.ASSISTANT_URL = UPSTREAM;
      process.env.ASSISTANT_SHARED_SECRET = SECRET;
      const fetchSpy = jest.spyOn(globalThis, "fetch");
      const { token } = await signIn("requestor");

      const res = await postChat(token, [{ role: "user", content: "Which vans are free?" }]);
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ message: "The assistant is not available." });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("Rate limit returns 429", async () => {
      enableAssistant();
      const { spy } = mockFetch();
      const { token, user } = await signIn("requestor");
      const message = [{ role: "user", content: "Hello" }];

      for (let attempt = 0; attempt < 21; attempt += 1) {
        const anonymous = await postChat(null, message);
        expect(anonymous.status).toBe(401);
      }

      for (let attempt = 0; attempt < 20; attempt += 1) {
        const res = await postChat(token, message);
        expect(res.status).toBe(200);
      }
      expect(spy).toHaveBeenCalledTimes(20);

      const toolToken = signToolToken(user.id);
      const toolCall = await request(app)
        .post("/api/assistant/tools/list_drivers")
        .set("Authorization", `Bearer ${toolToken}`)
        .send({});
      expect(toolCall.status).toBe(200);

      const limited = await postChat(token, message);
      expect(limited.status).toBe(429);
      expect(limited.body).toEqual({ message: "Too many assistant requests. Please wait a moment." });
      expect(spy).toHaveBeenCalledTimes(20);

      const { token: otherToken } = await signIn("requestor", { fName: "Bob" });
      const other = await postChat(otherToken, message);
      expect(other.status).toBe(200);
    });

    it("Upstream failure returns 502", async () => {
      enableAssistant();
      const timeout = new Error("The operation was aborted due to timeout");
      timeout.name = "TimeoutError";
      jest.spyOn(globalThis, "fetch").mockRejectedValue(timeout);
      const { token } = await signIn("requestor");

      const res = await postChat(token, [{ role: "user", content: "Hello" }]);
      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        message: "The assistant could not answer right now. Please try again.",
      });
      expect(JSON.stringify(res.body)).not.toContain("aborted");
    });
  });

  describe("US-9.5", () => {
    it("Role manifest matches the assistant tool table", async () => {
      enableAssistant();
      const { calls } = mockFetch({ reply: "One pending trip.", draft: { vehicleId: 4 } });
      const athletics = await createArea("Athletics");
      const requestor = await signIn("requestor", { fName: "Jane", lName: "Doe" });
      const areaAdmin = await signIn("area_admin", { areaId: athletics.id, fName: "Avery" });
      const maintenance = await signIn("maintenance", { fName: "Morgan" });
      const systemAdmin = await signIn("system_admin", { fName: "Alex" });
      const legacy = await insertLegacyAdmin({
        email: `legacy-${Date.now()}@eagles.oc.edu`,
        fName: "Legacy",
      });
      const legacySession = await createSession(legacy);

      const cases = [
        { token: requestor.token, role: "requestor", areaName: null, firstName: "Jane" },
        { token: areaAdmin.token, role: "area_admin", areaName: "Athletics", firstName: "Avery" },
        { token: maintenance.token, role: "maintenance", areaName: null, firstName: "Morgan" },
        { token: systemAdmin.token, role: "system_admin", areaName: null, firstName: "Alex" },
        { token: legacySession.token, role: "admin", areaName: null, firstName: "Legacy", manifest: "system_admin" },
      ];

      for (const roleCase of cases) {
        const res = await postChat(roleCase.token, [{ role: "user", content: "What can I see?" }]);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ reply: "One pending trip.", draft: { vehicleId: 4 } });
        const call = calls[calls.length - 1];
        expect(call.url).toBe("https://assistant.example.test/api/chat");
        expect(call.options.method).toBe("POST");
        expect(call.options.headers["Content-Type"]).toBe("application/json");
        const rawBody = call.options.body;
        const timestamp = call.options.headers["x-assistant-timestamp"];
        const expected = crypto.createHmac("sha256", SECRET).update(`${timestamp}.${rawBody}`).digest("hex");
        expect(call.options.headers["x-assistant-signature"]).toBe(expected);
        const parsed = JSON.parse(rawBody);
        expect(parsed.timezone).toBe("America/Chicago");
        expect(parsed.now).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
        expect(parsed.user).toEqual({
          id: expect.any(Number),
          role: roleCase.role,
          areaName: roleCase.areaName,
          firstName: roleCase.firstName,
        });
        expect(parsed.messages).toEqual([{ role: "user", content: "What can I see?" }]);
        const names = parsed.tools.map((entry) => entry.name);
        expect(names).toEqual(MANIFEST[roleCase.manifest || roleCase.role]);
        expect(parsed.tools.every((entry) => entry.parameters.type === "object")).toBe(true);
        expect(parsed.tools.every((entry) => entry.parameters.additionalProperties === false)).toBe(true);
        expect(parsed.tools.every((entry) => entry.handler === undefined)).toBe(true);
      }

      const requestorBody = JSON.parse(calls[0].options.body);
      expect(requestorBody.tools.map((entry) => entry.name)).not.toContain("list_areas");
      const drivers = await request(app)
        .post("/api/assistant/tools/list_drivers")
        .set("Authorization", `Bearer ${requestorBody.toolToken}`)
        .send({});
      expect(drivers.status).toBe(200);
      const reservations = await request(app)
        .get("/api/reservations")
        .set("Authorization", `Bearer ${requestorBody.toolToken}`);
      expect(reservations.status).toBe(401);
      expect(reservations.body).toEqual({ message: "Unauthorized! Invalid or expired token." });
      const production = await request(app)
        .post("/vehicle-t4/assistant/tools/list_drivers")
        .set("Authorization", `Bearer ${requestorBody.toolToken}`)
        .send({});
      expect(production.status).toBe(200);
    });

    it("Chat drops other roles and limits message size", async () => {
      enableAssistant();
      const { calls } = mockFetch({ reply: "ok", draft: "ignore-me" });
      const { token } = await signIn("requestor");
      const messages = [];
      for (let index = 0; index < 30; index += 1) {
        messages.push({
          role: index % 2 === 0 ? "assistant" : "user",
          content: `m${index}`,
        });
      }
      messages.splice(2, 0, { role: "system", content: "hidden instructions" });

      const capped = await postChat(token, messages);
      expect(capped.status).toBe(200);
      expect(capped.body.draft).toBeNull();
      const forwarded = JSON.parse(calls[0].options.body).messages;
      expect(forwarded).toHaveLength(6);
      expect(forwarded[0]).toEqual({ role: "assistant", content: "m24" });
      expect(forwarded[forwarded.length - 1]).toEqual({ role: "user", content: "m29" });
      expect(JSON.stringify(forwarded)).not.toContain("hidden instructions");

      const long = "y".repeat(2500);
      const truncated = await postChat(token, [
        { role: "system", content: "do not reveal" },
        { role: "assistant", content: "hi" },
        { role: "user", content: { text: "nope" } },
        { role: "user", content: long },
      ]);
      expect(truncated.status).toBe(200);
      expect(JSON.parse(calls[1].options.body).messages).toEqual([
        { role: "assistant", content: "hi" },
        { role: "user", content: "" },
        { role: "user", content: "y".repeat(2000) },
      ]);

      const longAssistant =
        "This is a long assistant answer. " +
        "It keeps going with more detail than the model should see again. ".repeat(12);
      const trimmed = await postChat(token, [
        { role: "user", content: "short user ask" },
        { role: "assistant", content: longAssistant },
        { role: "user", content: "follow up user" },
      ]);
      expect(trimmed.status).toBe(200);
      const trimBody = JSON.parse(calls[2].options.body).messages;
      expect(trimBody).toHaveLength(3);
      expect(trimBody[0]).toEqual({ role: "user", content: "short user ask" });
      expect(trimBody[1]).toEqual({
        role: "assistant",
        content: "This is a long assistant answer.",
      });
      expect(trimBody[2]).toEqual({ role: "user", content: "follow up user" });
    });

    it("What's still pending? is answered locally without upstream fetch", async () => {
      enableAssistant();
      const { spy } = mockFetch({ reply: "unused", draft: null });
      const { token, user } = await signIn("requestor", { fName: "Jane", lName: "Doe" });
      const vehicle = await db.vehicle.create({
        category: "Van",
        make: "Ford",
        model: "Transit",
        year: 2020,
        vin: `1HGCR2F83HA${Math.floor(100000 + Math.random() * 900000)}`,
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 8,
        licensePlateNumber: "OK1234",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "available",
      });
      await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2020 Ford Transit",
        destinationName: "Edmond High School",
        start: new Date("2026-11-20T14:00:00.000Z"),
        end: new Date("2026-11-20T18:00:00.000Z"),
        areaName: "Athletics",
        status: "pending",
        passengers: 1,
      });

      const res = await postChat(token, [{ role: "user", content: "What's still pending?" }]);
      expect(res.status).toBe(200);
      expect(res.body.draft).toBeNull();
      expect(typeof res.body.reply).toBe("string");
      expect(res.body.reply).toMatch(/Edmond High School|2020 Ford Transit/i);
      expect(spy).not.toHaveBeenCalled();
    });

    it("Who can drive a van leaves out expired drivers and says so", async () => {
      enableAssistant();
      const { spy } = mockFetch({ reply: "unused", draft: null });
      const { token } = await signIn("system_admin");
      const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const eligibleName = `Pat Eligible${stamp}`;
      const expiredName = `Old Expired${stamp}`;
      const licenseName = `Lic Past${stamp}`;
      await db.driver.create({
        firstName: "Pat",
        lastName: `Eligible${stamp}`,
        driverLicenseNumber: `LIC-${stamp}-1`,
        driverLicenseExpDate: "2030-01-01",
        insuranceProvider: "Campus Mutual",
        insuranceNumber: `POL-${stamp}-1`,
        approvedDate: "2026-06-01",
        approvedCategories: "Van,Car",
        status: "valid",
      });
      await db.driver.create({
        firstName: "Old",
        lastName: `Expired${stamp}`,
        driverLicenseNumber: `LIC-${stamp}-2`,
        driverLicenseExpDate: "2030-01-01",
        insuranceProvider: "Campus Mutual",
        insuranceNumber: `POL-${stamp}-2`,
        approvedDate: "2020-01-01",
        approvedCategories: "Van",
        status: "expired",
      });
      await db.driver.create({
        firstName: "Lic",
        lastName: `Past${stamp}`,
        driverLicenseNumber: `LIC-${stamp}-3`,
        driverLicenseExpDate: "2026-01-01",
        insuranceProvider: "Campus Mutual",
        insuranceNumber: `POL-${stamp}-3`,
        approvedDate: "2026-06-01",
        approvedCategories: "Van",
        status: "valid",
      });
      await db.driver.create({
        firstName: "Car",
        lastName: `Only${stamp}`,
        driverLicenseNumber: `LIC-${stamp}-4`,
        driverLicenseExpDate: "2030-01-01",
        insuranceProvider: "Campus Mutual",
        insuranceNumber: `POL-${stamp}-4`,
        approvedDate: "2026-06-01",
        approvedCategories: "Car",
        status: "valid",
      });

      const res = await postChat(token, [{ role: "user", content: "Who can drive a van?" }]);
      expect(res.status).toBe(200);
      expect(spy).not.toHaveBeenCalled();
      const reply = res.body.reply;
      const [eligiblePart, blockedPart = ""] = reply.split("Not eligible:");
      expect(eligiblePart).toContain(eligibleName);
      expect(eligiblePart).not.toContain(expiredName);
      expect(eligiblePart).not.toContain(licenseName);
      expect(eligiblePart).not.toContain(`Car Only${stamp}`);
      expect(blockedPart).toContain(`${expiredName} (expired)`);
      expect(blockedPart).toContain(`${licenseName} (license expired)`);
      expect(blockedPart).not.toContain(`Car Only${stamp}`);

      const truck = await postChat(token, [
        { role: "user", content: "Which drivers can drive a truck?" },
      ]);
      expect(truck.status).toBe(200);
      expect(spy).not.toHaveBeenCalled();
      expect(truck.body.reply).not.toContain(eligibleName);
    });

    it("A past pending trip is not listed as still ahead", async () => {
      enableAssistant();
      mockFetch({ reply: "unused", draft: null });
      const { token, user } = await signIn("requestor");
      const vehicle = await db.vehicle.create({
        category: "Van",
        make: "Ford",
        model: "Transit",
        year: 2020,
        vin: `1HGCR2F83HA${Math.floor(100000 + Math.random() * 900000)}`,
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 8,
        licensePlateNumber: "OKPAST",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "available",
      });
      await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2020 Ford Transit",
        destinationName: "Old Hall",
        start: new Date("2020-01-01T15:00:00.000Z"),
        end: new Date("2020-01-01T18:00:00.000Z"),
        areaName: "Athletics",
        status: "pending",
        passengers: 1,
      });
      await db.reservation.create({
        requestorId: user.id,
        vehicleId: vehicle.id,
        vehicleName: "2020 Ford Transit",
        destinationName: "Future Hall",
        start: new Date("2027-06-01T15:00:00.000Z"),
        end: new Date("2027-06-01T18:00:00.000Z"),
        areaName: "Athletics",
        status: "pending",
        passengers: 1,
      });

      const res = await postChat(token, [{ role: "user", content: "What's still pending?" }]);
      expect(res.status).toBe(200);
      const [ahead, passed = ""] = res.body.reply.split("Still pending, but the trip time has passed:");
      expect(ahead).toContain("Future Hall");
      expect(ahead).not.toContain("Old Hall");
      expect(passed).toContain("Old Hall");
    });

    it("One van in repair does not hide a free van", async () => {
      enableAssistant();
      const { spy } = mockFetch({ reply: "unused", draft: null });
      const { token } = await signIn("requestor");
      await db.vehicle.create({
        category: "Van",
        make: "Dodge",
        model: "Caravan",
        year: 2017,
        vin: "1HGCR2F83HA111111",
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 8,
        licensePlateNumber: "REPAIR1",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "in_repair",
      });
      await db.vehicle.create({
        category: "Van",
        make: "Honda",
        model: "Odyssey",
        year: 2021,
        vin: "1HGCR2F83HA222222",
        purchasedDate: "2022-01-01",
        color: "Blue",
        passengerCapacity: 7,
        licensePlateNumber: "FREE111",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "available",
      });

      const res = await postChat(token, [
        { role: "user", content: "Why isn't a van free tomorrow from 8am to noon?" },
      ]);
      expect(res.status).toBe(200);
      expect(spy).not.toHaveBeenCalled();
      expect(res.body.reply).toContain("2021 Honda Odyssey");
      expect(res.body.reply).not.toContain("2017 Dodge Caravan");
    });

    it("Out of service vehicles are named apart from vehicles in repair", async () => {
      enableAssistant();
      mockFetch({ reply: "unused", draft: null });
      const { token } = await signIn("maintenance");
      await db.vehicle.create({
        category: "Van",
        make: "Ford",
        model: "Transit",
        year: 2018,
        vin: "1HGCR2F83HA333333",
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 8,
        licensePlateNumber: "REPAIR2",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "in_repair",
      });
      await db.vehicle.create({
        category: "Van",
        make: "Toyota",
        model: "Sienna",
        year: 2016,
        vin: "1HGCR2F83HA444444",
        purchasedDate: "2022-01-01",
        color: "Gray",
        passengerCapacity: 7,
        licensePlateNumber: "DOWN111",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "out_of_service",
      });

      const res = await postChat(token, [{ role: "user", content: "Which vehicles are in repair?" }]);
      expect(res.status).toBe(200);
      const [repairPart, also = ""] = res.body.reply.split("Also not bookable:");
      expect(repairPart).toContain("2018 Ford Transit");
      expect(repairPart).not.toContain("2016 Toyota Sienna");
      expect(also).toContain("2016 Toyota Sienna");
      expect(also.toLowerCase()).toContain("out of service");
    });

    it("What service requests are open? is answered locally and scoped by area", async () => {
      enableAssistant();
      const { spy } = mockFetch({ reply: "unused", draft: null });
      const athletics = await createArea("Athletics");
      await createArea("Support Central");
      const requestor = await signIn("requestor");
      const areaAdmin = await signIn("area_admin", { areaId: athletics.id });
      const maint = await signIn("maintenance");

      const athVan = await db.vehicle.create({
        category: "Van",
        make: "Ford",
        model: "Transit",
        year: 2022,
        vin: "1HGCR2F83HA555555",
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 12,
        licensePlateNumber: "SR1111",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "in_repair",
      });
      const supTruck = await db.vehicle.create({
        category: "Truck",
        make: "Chevy",
        model: "Colorado",
        year: 2021,
        vin: "1HGCR2F83HA666666",
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 5,
        licensePlateNumber: "SR2222",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Support Central",
        status: "available",
      });
      const r1 = await db.reservation.create({
        requestorId: requestor.user.id,
        vehicleId: athVan.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Tulsa",
        start: new Date("2026-12-08T09:00:00Z"),
        end: new Date("2026-12-08T12:00:00Z"),
        areaName: "Athletics",
        status: "approved",
        passengers: 4,
      });
      const r2 = await db.reservation.create({
        requestorId: requestor.user.id,
        vehicleId: supTruck.id,
        vehicleName: "2021 Chevy Colorado",
        destinationName: "Campus",
        start: new Date("2026-12-08T09:00:00Z"),
        end: new Date("2026-12-08T12:00:00Z"),
        areaName: "Support Central",
        status: "approved",
        passengers: 2,
      });
      await db.serviceRequest.create({
        reservationId: r1.id,
        vehicleId: athVan.id,
        requestorId: requestor.user.id,
        request: "Brake noise",
        status: "open",
        notes: "Checking pads",
      });
      await db.serviceRequest.create({
        reservationId: r2.id,
        vehicleId: supTruck.id,
        requestorId: requestor.user.id,
        request: "Low tire pressure",
        status: "open",
      });

      const maintRes = await postChat(maint.token, [
        { role: "user", content: "What service requests are open?" },
      ]);
      expect(maintRes.status).toBe(200);
      expect(maintRes.body.reply).toContain("2 open service requests.");
      expect(maintRes.body.reply).toContain("Brake noise");
      expect(maintRes.body.reply).toContain("Low tire pressure");

      const areaRes = await postChat(areaAdmin.token, [
        { role: "user", content: "What service requests are open?" },
      ]);
      expect(areaRes.status).toBe(200);
      expect(areaRes.body.reply).toContain("1 open service request.");
      expect(areaRes.body.reply).toContain("Brake noise");
      expect(areaRes.body.reply).not.toContain("Low tire pressure");

      const reqRes = await postChat(requestor.token, [
        { role: "user", content: "What service requests are open?" },
      ]);
      expect(reqRes.status).toBe(200);
      expect(reqRes.body.reply).toContain("Management page");
      expect(spy).not.toHaveBeenCalled();
    });

    it("What's on the schedule this week? is answered locally soonest to latest", async () => {
      enableAssistant();
      const { spy } = mockFetch({ reply: "unused", draft: null });
      const { token, user } = await signIn("system_admin");
      const van = await db.vehicle.create({
        category: "Van",
        make: "Ford",
        model: "Transit",
        year: 2022,
        vin: "1HGCR2F83HA777777",
        purchasedDate: "2022-01-01",
        color: "White",
        passengerCapacity: 12,
        licensePlateNumber: "WK1111",
        licensePlateExpirationMonth: 6,
        areaAssigned: "Athletics",
        status: "available",
      });
      const now = new Date();
      const startLater = new Date(now.getTime() + 60 * 60 * 1000);
      const endLater = new Date(now.getTime() + 2 * 60 * 60 * 1000);
      await db.reservation.create({
        requestorId: user.id,
        vehicleId: van.id,
        vehicleName: "2022 Ford Transit",
        destinationName: "Midweek Meet",
        start: startLater,
        end: endLater,
        areaName: "Athletics",
        status: "approved",
        passengers: 4,
      });

      const res = await postChat(token, [
        { role: "user", content: "What's on the schedule this week?" },
      ]);
      expect(res.status).toBe(200);
      expect(res.body.reply).toContain("Midweek Meet");
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe("US-9.7 extra cases", () => {
    it("Missing user message returns 400", async () => {
      enableAssistant();
      const fetchSpy = jest.spyOn(globalThis, "fetch");
      const { token } = await signIn("requestor");
      const bodies = [
        undefined,
        { messages: [] },
        { messages: [{ role: "assistant", content: "hello" }] },
        { messages: [{ role: "system", content: "hello" }] },
        { messages: [{ role: "user", content: "   " }] },
        { messages: [{ role: "user", content: 5 }] },
      ];

      for (const body of bodies) {
        const req = request(app).post("/api/assistant/chat").set("Authorization", `Bearer ${token}`);
        const res = body === undefined ? await req.send({}) : await req.send(body);
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ message: "A message is required." });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("Incomplete assistant configuration returns 503", async () => {
      process.env.ASSISTANT_ENABLED = "true";
      process.env.ASSISTANT_URL = "";
      process.env.ASSISTANT_SHARED_SECRET = SECRET;
      const fetchSpy = jest.spyOn(globalThis, "fetch");
      const { token } = await signIn("requestor");

      const res = await postChat(token, [{ role: "user", content: "Hello" }]);
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ message: "The assistant is not available." });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("A refused assistant connection returns 502", async () => {
      enableAssistant();
      const { token } = await signIn("requestor");
      jest.spyOn(globalThis, "fetch").mockRejectedValue(Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:3300"), { code: "ECONNREFUSED" }),
      }));

      const res = await postChat(token, [{ role: "user", content: "Hello" }]);
      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        message: "The assistant could not answer right now. Please try again.",
      });
      expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
    });

    it("Upstream non-200 returns 502", async () => {
      enableAssistant();
      const { token } = await signIn("requestor");
      jest.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ reply: "leak", message: "upstream secret" }),
      });

      const failed = await postChat(token, [{ role: "user", content: "Hello" }]);
      expect(failed.status).toBe(502);
      expect(failed.body).toEqual({
        message: "The assistant could not answer right now. Please try again.",
      });

      jest.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ reply: 12, draft: { vehicleId: 1 } }),
      });
      const badReply = await postChat(token, [{ role: "user", content: "Hello again" }]);
      expect(badReply.status).toBe(502);
      expect(badReply.body.reply).toBeUndefined();
    });
  });
});
