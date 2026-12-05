import jwt from "jsonwebtoken";
import request from "supertest";
import db from "../app/models/index.js";
import authConfig from "../app/config/auth.config.js";
import { syncTestDatabase } from "./helpers.js";

const { default: app } = await import("../server.js");

async function createUserAndToken({ email, role }) {
  const user = await db.user.create({
    fName: "Test",
    lName: "User",
    email,
    googleSub: `sub-${role}-${Date.now()}-${Math.random()}`,
    role,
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

describe("Feature 8 — Admin Page API", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  it("Admin successfully accesses the admin page", async () => {
    const { token } = await createUserAndToken({
      email: "admin-test@eagles.oc.edu",
      role: "admin",
    });

    const res = await request(app)
      .get("/vehicle-t4/admin/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.schedules)).toBe(true);
  });

  it("Requestor is blocked from the admin page", async () => {
    const { token } = await createUserAndToken({
      email: "requestor-test@eagles.oc.edu",
      role: "requestor",
    });

    const res = await request(app)
      .get("/vehicle-t4/admin/schedule")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it("Maintenance is blocked from the admin page", async () => {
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