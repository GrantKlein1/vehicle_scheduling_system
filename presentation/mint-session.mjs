import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "backend");

const inline = `
import db from "./app/models/index.js";
import jwt from "jsonwebtoken";
import authConfig from "./app/config/auth.config.js";

const email = process.argv[1];
const user = await db.user.findOne({ where: { email }, include: [{ model: db.area }] });
if (!user) {
  console.error("User not found:", email);
  process.exit(1);
}
const token = jwt.sign({ id: user.id }, authConfig.secret, { expiresIn: "24h" });
const expirationDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
await db.session.create({
  token,
  email: user.email,
  expirationDate,
  userId: user.id,
});
const payload = {
  userId: user.id,
  email: user.email,
  fName: user.fName,
  lName: user.lName,
  role: user.role,
  areaId: user.areaId ?? null,
  areaName: user.area?.name ?? null,
  token,
};
process.stdout.write(JSON.stringify(payload));
await db.sequelize.close();
`;

export function mintSession(email) {
  const result = spawnSync(
    "node",
    ["--input-type=module", "-e", inline, email],
    { cwd: backendDir, encoding: "utf8", env: { ...process.env } }
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || "mint-session failed");
  }
  return JSON.parse(result.stdout.trim());
}