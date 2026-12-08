import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.join(__dirname, "../backend");
const DECK_PURPOSE = "Presentation deck demo trip";
const DECK_DRIVER_NAME = "Marcus Reed";
const DECK_DRIVER_EMAIL = "marcus.reed@eagles.oc.edu";

function loadBackendEnv() {
  const envText = fs.readFileSync(path.join(backendRoot, ".env"), "utf8");
  for (const line of envText.split("\n")) {
    const m = line.match(/^([^#=]+)=(.+)$/);
    if (!m) continue;
    const key = m[1].trim();
    let val = m[2].trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    process.env[key] = val;
  }
}

let deckDbHandle = null;

async function getDeckDb() {
  if (deckDbHandle) return deckDbHandle;
  const priorCwd = process.cwd();
  process.chdir(backendRoot);
  loadBackendEnv();
  const { default: db } = await import(pathToFileURL(path.join(backendRoot, "app/models/index.js")).href);
  const { Op } = db.Sequelize;
  await db.sequelize.authenticate();
  deckDbHandle = { db, Op, priorCwd };
  return deckDbHandle;
}

export async function closeDeckDb() {
  if (!deckDbHandle) return;
  const { db, priorCwd } = deckDbHandle;
  await db.sequelize.close();
  process.chdir(priorCwd);
  deckDbHandle = null;
}

async function withDeckDb(run) {
  const { db, Op } = await getDeckDb();
  return run(db, Op);
}

export async function prepareDeckDatabase() {
  execSync("npm run seed", { cwd: backendRoot, stdio: "inherit" });

  return withDeckDb(async (db, Op) => {

  const stale = await db.reservation.findAll({
    where: {
      [Op.or]: [{ id: { [Op.gte]: 36 } }, { purpose: { [Op.like]: "Presentation deck%" } }],
    },
    attributes: ["id"],
  });
  const staleIds = stale.map((r) => r.id);
  if (staleIds.length > 0) {
    await db.reservationVehicle.destroy({ where: { reservationId: staleIds } });
    await db.reservation.destroy({ where: { id: staleIds } });
  }

  const sarah = await db.user.findOne({ where: { email: "sarah.jenkins@eagles.oc.edu" } });
  const { vehicleDisplayName } = await import(
    pathToFileURL(path.join(backendRoot, "app/services/reservationQueries.js")).href
  );
  const vehicle = await db.vehicle.findOne({
    where: { model: "Silverado", make: "Chevrolet" },
  });
  if (!sarah || !vehicle) {
    throw new Error("Seed data missing requestor or Silverado vehicle");
  }

  let showcase = await db.reservation.findOne({
    where: { requestorId: sarah.id, purpose: DECK_PURPOSE, status: "approved" },
  });

  const tripStart = new Date(2027, 0, 30, 9, 0, 0);
  const tripEnd = new Date(2027, 0, 30, 17, 0, 0);

  if (!showcase) {
    showcase = await db.reservation.create({
      requestorId: sarah.id,
      status: "approved",
      vehicleId: vehicle.id,
      vehicleName: vehicleDisplayName(vehicle),
      destinationName: "University of Central Oklahoma",
      start: tripStart,
      end: tripEnd,
      areaName: "Athletics",
      purpose: DECK_PURPOSE,
      driverName: null,
      driverEmail: null,
      passengers: 4,
    });
    await db.reservationVehicle.create({
      reservationId: showcase.id,
      vehicleId: vehicle.id,
      vehicleName: vehicleDisplayName(vehicle),
    });
  } else {
    await showcase.update({
      driverName: null,
      driverEmail: null,
      start: tripStart,
      end: tripEnd,
      destinationName: "University of Central Oklahoma",
      vehicleId: vehicle.id,
      vehicleName: vehicleDisplayName(vehicle),
    });
  }

    console.log(`Deck showcase reservation #${showcase.id} (${showcase.status}) ready for slide 4 step 1.`);

    return showcase.id;
  });
}

export async function createDeckPendingReservation() {
  return withDeckDb(async (db, Op) => {
    const { vehicleDisplayName } = await import(
      pathToFileURL(path.join(backendRoot, "app/services/reservationQueries.js")).href
    );
    const sarah = await db.user.findOne({ where: { email: "sarah.jenkins@eagles.oc.edu" } });
    const vehicle = await db.vehicle.findOne({
      where: { model: "Transit", make: "Ford", year: 2023 },
    });
    if (!sarah || !vehicle) {
      throw new Error("Seed data missing requestor or deck pending vehicle");
    }

    const tripStart = new Date(2027, 0, 30, 9, 0, 0);
    const tripEnd = new Date(2027, 0, 30, 17, 0, 0);

    const stalePending = await db.reservation.findAll({
      where: { requestorId: sarah.id, status: "pending", purpose: DECK_PURPOSE },
      attributes: ["id"],
    });
    const staleIds = stalePending.map((r) => r.id);
    if (staleIds.length) {
      await db.reservationVehicle.destroy({ where: { reservationId: staleIds } });
      await db.reservation.destroy({ where: { id: staleIds } });
    }

    const pending = await db.reservation.create({
      requestorId: sarah.id,
      status: "pending",
      vehicleId: vehicle.id,
      vehicleName: vehicleDisplayName(vehicle),
      destinationName: "University of Central Oklahoma",
      start: tripStart,
      end: tripEnd,
      areaName: "Athletics",
      purpose: DECK_PURPOSE,
      driverName: DECK_DRIVER_NAME,
      driverEmail: DECK_DRIVER_EMAIL,
      passengers: 4,
    });
    await db.reservationVehicle.create({
      reservationId: pending.id,
      vehicleId: vehicle.id,
      vehicleName: vehicleDisplayName(vehicle),
    });

    console.log(`Deck pending reservation #${pending.id} ready for slide 4 step 3.`);
    return pending.id;
  });
}