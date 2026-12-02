#!/usr/bin/env node
/**
 * Download NHTSA vPIC makes/models, filter, and write vehicleCatalog.data.json.
 * Usage: npm run catalog:vehicles
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const outPath = join(rootDir, "frontend", "src", "config", "vehicleCatalog.data.json");

const BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";
const CONCURRENCY = 4;
const RETRIEVED = "2026-12-02";

const WHITELIST = [
  "Acura",
  "Alfa Romeo",
  "Audi",
  "BMW",
  "Buick",
  "Cadillac",
  "Chevrolet",
  "Chrysler",
  "Dodge",
  "Fiat",
  "Ford",
  "Genesis",
  "GMC",
  "Honda",
  "Hummer",
  "Hyundai",
  "Infiniti",
  "Isuzu",
  "Jaguar",
  "Jeep",
  "Kia",
  "Land Rover",
  "Lexus",
  "Lincoln",
  "Lucid",
  "Mazda",
  "Mercedes-Benz",
  "Mercury",
  "Mini",
  "Mitsubishi",
  "Nissan",
  "Oldsmobile",
  "Plymouth",
  "Polestar",
  "Pontiac",
  "Porsche",
  "Ram",
  "Rivian",
  "Saab",
  "Saturn",
  "Scion",
  "Subaru",
  "Suzuki",
  "Tesla",
  "Toyota",
  "Volkswagen",
  "Volvo",
];

const REQUIRED_NHTSA_MAKES = ["Ford", "Chevrolet", "Toyota", "Honda", "Ram"];

const SPECIAL_DISPLAY = {
  BMW: "BMW",
  GMC: "GMC",
  RAM: "Ram",
  MINI: "Mini",
  "MERCEDES-BENZ": "Mercedes-Benz",
};

const VAN_LINES = {
  Ford: ["transit", "e-series", "econoline", "windstar", "freestar", "aerostar"],
  Chevrolet: ["express", "astro", "city express", "uplander", "venture"],
  GMC: ["savana", "safari"],
  Ram: ["promaster"],
  Dodge: ["caravan", "sprinter"],
  "Mercedes-Benz": ["sprinter", "metris"],
  Honda: ["odyssey"],
  Toyota: ["sienna", "previa"],
  Chrysler: ["pacifica", "voyager", "town & country", "town and country"],
  Nissan: ["nv200", "nv1500", "nv2500", "nv3500", "quest"],
  Kia: ["carnival", "sedona"],
  Volkswagen: ["eurovan", "routan", "id. buzz"],
  Hyundai: ["entourage"],
  Mazda: ["mpv"],
  Buick: ["terraza"],
  Saturn: ["relay"],
  Pontiac: ["montana"],
  Oldsmobile: ["silhouette"],
};

const GOLF_CART = {
  "Club Car": ["Onward", "Villager", "Carryall", "Precedent", "Tempo"],
  "EZ-GO": ["Liberty", "Express", "RXV", "TXT", "Valor"],
  Yamaha: ["Drive2", "Concierge", "UMAX"],
  Cushman: ["Hauler", "Shuttle"],
  "Star EV": ["Capella", "Sirius"],
  Icon: ["i40", "i60"],
  Tomberlin: ["Engage", "Vanish"],
};

const NOISE_RE = /chassis|cutaway|stripped|incomplete|glider/i;

const PICKUP_RES = {
  Chevrolet: [/^(Silverado|Colorado|S-10|Avalanche|SSR)/i],
  Dodge: [/^(Dakota|Ram (1500|2500|3500))/i],
  Ford: [/^(F-\d|F-Super Duty|Ranger|Maverick)/i],
  GMC: [/^(Sierra|Canyon|Sonoma)/i],
  Honda: [/^Ridgeline/i],
  Jeep: [/^Gladiator/i],
  Nissan: [/^(Frontier|Titan)/i],
  Ram: [/^(1500|2500|3500|Dakota)/i],
  Rivian: [/^R1T/i],
  Toyota: [/^(Tacoma|Tundra)/i],
};

const VEHICLE_TYPES = ["car", "truck"];

function displayMakeName(nhtsaMakeName) {
  const upper = nhtsaMakeName.trim().toUpperCase();
  if (SPECIAL_DISPLAY[upper]) return SPECIAL_DISPLAY[upper];
  return upper
    .split(/\s+/)
    .map((word) =>
      word
        .split("-")
        .map((part) => (part ? part[0] + part.slice(1).toLowerCase() : ""))
        .join("-")
    )
    .join(" ");
}

function whitelistKey(displayName) {
  return displayName.toLowerCase();
}

const whitelistByKey = new Map(WHITELIST.map((m) => [whitelistKey(m), m]));

async function fetchJson(url) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "vehicle-scheduling-catalog/1.0",
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
  }
  throw lastErr;
}

async function fetchMakesForType(vehicleType) {
  const data = await fetchJson(
    `${BASE}/GetMakesForVehicleType/${encodeURIComponent(vehicleType)}?format=json`
  );
  return data.Results ?? [];
}

async function resolveMpvType() {
  const mpv = await fetchMakesForType("mpv");
  if (mpv.length > 0) return { type: "mpv", makes: mpv };
  const full = await fetchMakesForType("Multipurpose Passenger Vehicle");
  return { type: "Multipurpose Passenger Vehicle", makes: full };
}

async function fetchModels(makeId, vehicleType) {
  const data = await fetchJson(
    `${BASE}/GetModelsForMakeIdYear/makeId/${makeId}/vehicletype/${encodeURIComponent(vehicleType)}?format=json`
  );
  return data.Results ?? [];
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i], i);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function isVan(makeDisplay, modelName) {
  const stems = VAN_LINES[makeDisplay];
  if (!stems) return false;
  const lower = modelName.toLowerCase();
  if (makeDisplay === "Mazda") {
    return lower === "mpv";
  }
  if (makeDisplay === "Ford" && /^e-\d/i.test(modelName)) return true;
  return stems.some((stem) => lower.includes(stem));
}

function isPickup(makeDisplay, modelName) {
  const patterns = PICKUP_RES[makeDisplay];
  if (!patterns) return false;
  return patterns.some((pattern) => pattern.test(modelName));
}

function isChassisCode(modelName) {
  const compact = modelName.trim();
  if (/^[A-Z]{1,4}\d{3,}[A-Z0-9]*$/i.test(compact)) return true;
  if (/^[A-Z]{1,3}-\d{2,4}[A-Z0-9]*$/i.test(compact)) {
    return !/^(F|E)-\d/i.test(compact);
  }
  return false;
}

function passesFilters(modelName) {
  const trimmed = modelName.trim();
  if (!trimmed) return false;
  if (trimmed.length > 40) return false;
  if (NOISE_RE.test(trimmed)) return false;
  if (isChassisCode(trimmed)) return false;
  return true;
}

function reconcileCategories(raw) {
  const makes = new Set([
    ...Object.keys(raw.Car),
    ...Object.keys(raw.Truck),
    ...Object.keys(raw.Van),
  ]);

  for (const make of makes) {
    const vanKeys = new Set((raw.Van[make] ?? []).map((model) => model.toLowerCase()));
    for (const category of ["Car", "Truck"]) {
      if (!raw[category][make]) continue;
      raw[category][make] = raw[category][make].filter(
        (model) => !vanKeys.has(model.toLowerCase())
      );
    }

    if (raw.Car[make]) {
      const stay = [];
      const moved = [];
      for (const model of raw.Car[make]) {
        if (isPickup(make, model)) moved.push(model);
        else stay.push(model);
      }
      raw.Car[make] = stay;
      if (moved.length > 0) {
        raw.Truck[make] = [...(raw.Truck[make] ?? []), ...moved];
      }
    }

    if (raw.Car[make] && raw.Truck[make]) {
      const carKeys = new Set(raw.Car[make].map((model) => model.toLowerCase()));
      raw.Truck[make] = raw.Truck[make].filter((model) => !carKeys.has(model.toLowerCase()));
    }
  }
}

function dedupeModels(models) {
  const seen = new Set();
  const out = [];
  for (const name of models) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function sortCategoryMap(byMake) {
  const sorted = {};
  for (const make of Object.keys(byMake).sort((a, b) => a.localeCompare(b))) {
    const models = dedupeModels(byMake[make].filter(passesFilters));
    models.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (models.length > 0) sorted[make] = models;
  }
  return sorted;
}

function assertRequired(output) {
  const errors = [];
  const truckFord = output.categories.Truck?.Ford ?? [];
  if (!truckFord.some((m) => m.toLowerCase() === "f-150")) {
    errors.push("Truck/Ford must include F-150");
  }
  const vanFord = output.categories.Van?.Ford ?? [];
  if (!vanFord.some((m) => m.toLowerCase().includes("transit"))) {
    errors.push("Van/Ford must include a model containing Transit");
  }
  const golfClub = output.categories["Golf Cart"]?.["Club Car"] ?? [];
  if (!golfClub.some((m) => m === "Onward")) {
    errors.push('Golf Cart/Club Car must include Onward');
  }
  if (errors.length) {
    throw new Error(`Catalog validation failed:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  }
}

async function main() {
  console.log("Fetching NHTSA makes (car, truck, mpv)...");
  const [carMakes, truckMakes, mpvResolved] = await Promise.all([
    fetchMakesForType("car"),
    fetchMakesForType("truck"),
    resolveMpvType(),
  ]);

  const mpvMakes = mpvResolved.makes;
  const mpvType = mpvResolved.type;
  console.log(`  car: ${carMakes.length}, truck: ${truckMakes.length}, ${mpvType}: ${mpvMakes.length}`);

  /** @type {Map<number, { id: number, nhtsaName: string, types: Set<string> }>} */
  const makeRegistry = new Map();

  function ingest(makes, vtype) {
    for (const row of makes) {
      const id = row.MakeId;
      const name = row.MakeName;
      if (id == null || !name) continue;
      let entry = makeRegistry.get(id);
      if (!entry) {
        entry = { id, nhtsaName: name, types: new Set() };
        makeRegistry.set(id, entry);
      }
      entry.types.add(vtype);
    }
  }

  ingest(carMakes, "car");
  ingest(truckMakes, "truck");
  ingest(mpvMakes, mpvType);

  /** @type {Map<string, { makeId: number, display: string, types: Set<string> }>} */
  const selectedMakes = new Map();

  for (const entry of makeRegistry.values()) {
    const display = displayMakeName(entry.nhtsaName);
    const canonical = whitelistByKey.get(whitelistKey(display));
    if (!canonical) continue;
    const key = whitelistKey(canonical);
    const existing = selectedMakes.get(key);
    if (!existing) {
      selectedMakes.set(key, {
        makeId: entry.id,
        display: canonical,
        types: new Set(entry.types),
      });
    } else {
      for (const t of entry.types) existing.types.add(t);
    }
  }

  for (const required of REQUIRED_NHTSA_MAKES) {
    if (!selectedMakes.has(whitelistKey(required))) {
      throw new Error(`Required make missing from NHTSA results: ${required}`);
    }
  }

  const skipped = WHITELIST.filter((m) => !selectedMakes.has(whitelistKey(m)));
  if (skipped.length) {
    console.log(`Skipping whitelist makes not returned by NHTSA: ${skipped.join(", ")}`);
  }

  /** @type {{ Car: Record<string, string[]>, Truck: Record<string, string[]>, Van: Record<string, string[]> }} */
  const raw = { Car: {}, Truck: {}, Van: {} };

  const makeList = [...selectedMakes.values()].sort((a, b) =>
    a.display.localeCompare(b.display)
  );

  console.log(`Fetching models for ${makeList.length} whitelisted makes...`);

  await mapPool(makeList, CONCURRENCY, async (make) => {
    const buckets = { Car: [], Truck: [], Van: [] };

    for (const vtype of make.types) {
      let rows;
      try {
        rows = await fetchModels(make.makeId, vtype);
      } catch (err) {
        console.warn(`  warning: models for ${make.display} (${vtype}): ${err.message}`);
        continue;
      }

      const defaultCat =
        vtype === "truck" ? "Truck" : "Car"; // car and mpv -> Car

      for (const row of rows) {
        const modelName = (row.Model_Name ?? "").trim();
        if (!modelName) continue;
        if (isVan(make.display, modelName)) {
          buckets.Van.push(modelName);
        } else {
          buckets[defaultCat].push(modelName);
        }
      }
    }

    for (const cat of ["Car", "Truck", "Van"]) {
      if (buckets[cat].length) raw[cat][make.display] = buckets[cat];
    }
  });

  reconcileCategories(raw);

  const categories = {
    "Golf Cart": sortCategoryMap({ ...GOLF_CART }),
    Truck: sortCategoryMap(raw.Truck),
    Car: sortCategoryMap(raw.Car),
    Van: sortCategoryMap(raw.Van),
  };

  const output = {
    source: "NHTSA vPIC",
    retrieved: RETRIEVED,
    categories,
  };

  assertRequired(output);

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`Wrote ${outPath}`);
  for (const category of Object.keys(categories)) {
    console.log(`  ${category}: ${Object.keys(categories[category]).length} makes`);
  }
}

async function refilter() {
  const existing = JSON.parse(await readFile(outPath, "utf8"));
  const raw = { Car: {}, Truck: {}, Van: {} };

  for (const category of ["Car", "Truck", "Van"]) {
    for (const [make, models] of Object.entries(existing.categories?.[category] ?? {})) {
      for (const model of models) {
        const destination = isVan(make, model) ? "Van" : category;
        raw[destination][make] ??= [];
        raw[destination][make].push(model);
      }
    }
  }

  reconcileCategories(raw);

  const categories = {
    "Golf Cart": sortCategoryMap({ ...GOLF_CART }),
    Truck: sortCategoryMap(raw.Truck),
    Car: sortCategoryMap(raw.Car),
    Van: sortCategoryMap(raw.Van),
  };

  const output = {
    source: existing.source ?? "NHTSA vPIC",
    retrieved: existing.retrieved ?? RETRIEVED,
    categories,
  };

  assertRequired(output);
  await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`Refiltered ${outPath}`);
  for (const category of Object.keys(categories)) {
    console.log(`  ${category}: ${Object.keys(categories[category]).length} makes`);
  }
}

const run = process.argv.includes("--refilter") ? refilter : main;
run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});