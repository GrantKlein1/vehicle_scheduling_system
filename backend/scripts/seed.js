#!/usr/bin/env node
/**
 * Idempotent development seed script for the Vehicle Scheduling System.
 * Populates areas, users (requestors & area admins), destinations, drivers,
 * vehicles across all categories/areas/statuses, mileage & service logs,
 * reservations across all statuses & weeks, and open/closed service requests.
 *
 * Usage: node scripts/seed.js
 */
import db from "../app/models/index.js";
import { ROLES } from "../app/authorization/roles.js";
import { vehicleDisplayName } from "../app/services/reservationQueries.js";

function dateOnlyOffset(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function localAt(daysFromToday, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function hoursFromNow(offsetHours) {
  return new Date(Date.now() + offsetHours * 60 * 60 * 1000);
}

function startOfCurrentWeekSundayOffset() {
  return -new Date().getDay();
}

async function ensureUsers(areaByName) {
  const userSpecs = [
    {
      email: "sarah.jenkins@eagles.oc.edu",
      fName: "Sarah",
      lName: "Jenkins",
      role: ROLES.REQUESTOR,
      areaId: null,
    },
    {
      email: "marcus.reed@eagles.oc.edu",
      fName: "Marcus",
      lName: "Reed",
      role: ROLES.REQUESTOR,
      areaId: null,
    },
    {
      email: "emily.chen@eagles.oc.edu",
      fName: "Emily",
      lName: "Chen",
      role: ROLES.REQUESTOR,
      areaId: null,
    },
    {
      email: "david.patel@eagles.oc.edu",
      fName: "David",
      lName: "Patel",
      role: ROLES.REQUESTOR,
      areaId: null,
    },
    {
      email: "rachel.brooks@eagles.oc.edu",
      fName: "Rachel",
      lName: "Brooks",
      role: ROLES.REQUESTOR,
      areaId: null,
    },
    {
      email: "athletics.admin@eagles.oc.edu",
      fName: "Taylor",
      lName: "Brooks",
      role: ROLES.AREA_ADMIN,
      areaId: areaByName.get("Athletics")?.id ?? null,
    },
    {
      email: "support.admin@eagles.oc.edu",
      fName: "Jordan",
      lName: "Vance",
      role: ROLES.AREA_ADMIN,
      areaId: areaByName.get("Support Central")?.id ?? null,
    },
  ];

  const byEmail = new Map();
  for (const spec of userSpecs) {
    const [user] = await db.user.findOrCreate({
      where: { email: spec.email },
      defaults: { ...spec, googleSub: null },
    });
    byEmail.set(user.email, user);
  }
  const allUsers = await db.user.findAll();
  for (const user of allUsers) {
    byEmail.set(user.email, user);
  }
  return byEmail;
}

async function ensureDestinations() {
  const destSpecs = [
    {
      name: "Paycom Center",
      addressLine1: "100 W Reno Ave",
      addressLine2: null,
      city: "Oklahoma City",
      state: "OK",
      zip: "73102",
    },
    {
      name: "Oral Roberts University",
      addressLine1: "7777 S Lewis Ave",
      addressLine2: null,
      city: "Tulsa",
      state: "OK",
      zip: "74171",
    },
    {
      name: "Will Rogers World Airport",
      addressLine1: "7100 Terminal Dr",
      addressLine2: null,
      city: "Oklahoma City",
      state: "OK",
      zip: "73159",
    },
    {
      name: "Science Museum Oklahoma",
      addressLine1: "2020 Remington Pl",
      addressLine2: null,
      city: "Oklahoma City",
      state: "OK",
      zip: "73111",
    },
    {
      name: "University of Central Oklahoma",
      addressLine1: "100 N University Dr",
      addressLine2: null,
      city: "Edmond",
      state: "OK",
      zip: "73034",
    },
    {
      name: "Southern Nazarene University",
      addressLine1: "6729 NW 39th Expy",
      addressLine2: null,
      city: "Bethany",
      state: "OK",
      zip: "73008",
    },
    {
      name: "Oklahoma State Capitol",
      addressLine1: "2300 N Lincoln Blvd",
      addressLine2: null,
      city: "Oklahoma City",
      state: "OK",
      zip: "73105",
    },
    {
      name: "Falls Creek Conference Center",
      addressLine1: "6714 Hwy 77D",
      addressLine2: null,
      city: "Davis",
      state: "OK",
      zip: "73030",
    },
    {
      name: "Gaylord University Center",
      addressLine1: "2501 E Memorial Rd",
      addressLine2: null,
      city: "Edmond",
      state: "OK",
      zip: "73013",
    },
    {
      name: "Harding Fine Arts Academy",
      addressLine1: "3333 N Shartel Ave",
      addressLine2: null,
      city: "Oklahoma City",
      state: "OK",
      zip: "73118",
    },
  ];

  for (const spec of destSpecs) {
    await db.destination.findOrCreate({
      where: { name: spec.name },
      defaults: spec,
    });
  }
}

async function ensureDrivers() {
  const driverSpecs = [
    {
      firstName: "Marcus",
      lastName: "Reed",
      driverLicenseNumber: "OKDL9041827",
      driverLicenseExpDate: "2028-09-10",
      insuranceProvider: "State Farm",
      insuranceNumber: "SF-8834210",
      approvedDate: "2026-06-15",
      approvedCategories: "Car, Van, Truck, Golf Cart",
      status: "valid",
    },
    {
      firstName: "Sarah",
      lastName: "Jenkins",
      driverLicenseNumber: "OKDL7739201",
      driverLicenseExpDate: "2029-03-22",
      insuranceProvider: "GEICO",
      insuranceNumber: "GE-5519082",
      approvedDate: "2026-08-01",
      approvedCategories: "Car, Van",
      status: "valid",
    },
    {
      firstName: "Taylor",
      lastName: "Brooks",
      driverLicenseNumber: "OKDL5192834",
      driverLicenseExpDate: "2028-11-30",
      insuranceProvider: "Progressive",
      insuranceNumber: "PR-2291044",
      approvedDate: "2026-09-12",
      approvedCategories: "Van, Truck, Golf Cart",
      status: "valid",
    },
    {
      firstName: "Emily",
      lastName: "Chen",
      driverLicenseNumber: "OKDL6384729",
      driverLicenseExpDate: "2027-12-15",
      insuranceProvider: "USAA",
      insuranceNumber: "US-7741290",
      approvedDate: "2026-04-20",
      approvedCategories: "Car, Golf Cart",
      status: "valid",
    },
    {
      firstName: "David",
      lastName: "Patel",
      driverLicenseNumber: "OKDL8120945",
      driverLicenseExpDate: "2029-07-04",
      insuranceProvider: "Allstate",
      insuranceNumber: "AL-9034182",
      approvedDate: "2026-10-01",
      approvedCategories: "Car, Van, Truck",
      status: "valid",
    },
    {
      firstName: "Carlos",
      lastName: "Rivera",
      driverLicenseNumber: "OKDL3901284",
      driverLicenseExpDate: "2027-08-19",
      insuranceProvider: "Liberty Mutual",
      insuranceNumber: "LM-4401928",
      approvedDate: "2025-05-10",
      approvedCategories: "Truck, Golf Cart",
      status: "expired",
    },
  ];

  for (const spec of driverSpecs) {
    await db.driver.findOrCreate({
      where: { driverLicenseNumber: spec.driverLicenseNumber },
      defaults: spec,
    });
  }
}

async function ensureVehicles() {
  const vehicleSpecs = [
    {
      key: "ath-transit-white",
      category: "Van",
      make: "Ford",
      model: "Transit",
      year: 2023,
      vin: "1FTBW2CM5PKA10101",
      purchasedDate: "2023-04-12",
      color: "White",
      passengerCapacity: 12,
      licensePlateNumber: "OCATH01",
      licensePlateExpirationMonth: 5,
      areaAssigned: "Athletics",
      status: "available",
      mileage: [
        { daysAgo: 90, currentMileage: 28410 },
        { daysAgo: 30, currentMileage: 30120 },
        { daysAgo: 4, currentMileage: 31450 },
      ],
      services: [
        {
          daysAgo: 65,
          servicePerformed: "Oil change",
          comments: "Full synthetic 5W-30 oil and filter.",
        },
        {
          daysAgo: 30,
          servicePerformed: "Tire rotation",
          comments: "Rotated all four tires; tread at 7/32.",
        },
      ],
    },
    {
      key: "ath-transit-silver",
      category: "Van",
      make: "Ford",
      model: "Transit",
      year: 2022,
      vin: "1FTBW2CM8NKA10102",
      purchasedDate: "2022-08-18",
      color: "Silver",
      passengerCapacity: 15,
      licensePlateNumber: "OCATH02",
      licensePlateExpirationMonth: 8,
      areaAssigned: "Athletics",
      status: "checked_out",
      mileage: [
        { daysAgo: 60, currentMileage: 44100 },
        { daysAgo: 7, currentMileage: 45890 },
      ],
      services: [
        {
          daysAgo: 40,
          servicePerformed: "Inspection",
          comments: "Pre-season athletics safety inspection passed.",
        },
      ],
    },
    {
      key: "ath-pacifica-navy",
      category: "Van",
      make: "Chrysler",
      model: "Pacifica",
      year: 2024,
      vin: "2C4RC1BG9RR101003",
      purchasedDate: "2024-02-05",
      color: "Navy",
      passengerCapacity: 7,
      licensePlateNumber: "OCATH03",
      licensePlateExpirationMonth: 2,
      areaAssigned: "Athletics",
      status: "in_repair",
      mileage: [
        { daysAgo: 50, currentMileage: 14200 },
        { daysAgo: 3, currentMileage: 15640 },
      ],
      services: [
        {
          daysAgo: 45,
          servicePerformed: "Oil change",
          comments: "Routine 15k service.",
        },
      ],
    },
    {
      key: "sup-camry-charcoal",
      category: "Car",
      make: "Toyota",
      model: "Camry",
      year: 2023,
      vin: "4T1G11AK5PU101004",
      purchasedDate: "2023-06-22",
      color: "Charcoal",
      passengerCapacity: 5,
      licensePlateNumber: "OCSUP04",
      licensePlateExpirationMonth: 7,
      areaAssigned: "Support Central",
      status: "checked_out",
      mileage: [
        { daysAgo: 75, currentMileage: 19300 },
        { daysAgo: 5, currentMileage: 21085 },
      ],
      services: [
        {
          daysAgo: 55,
          servicePerformed: "Tire rotation",
          comments: "Balanced front wheels.",
        },
      ],
    },
    {
      key: "ath-crv-blue",
      category: "Car",
      make: "Honda",
      model: "CR-V",
      year: 2022,
      vin: "2HKRW2H50NH101005",
      purchasedDate: "2022-03-14",
      color: "Blue",
      passengerCapacity: 5,
      licensePlateNumber: "OCATH05",
      licensePlateExpirationMonth: 4,
      areaAssigned: "Athletics",
      status: "available",
      mileage: [
        { daysAgo: 40, currentMileage: 36720 },
        { daysAgo: 6, currentMileage: 37410 },
      ],
      services: [
        {
          daysAgo: 20,
          servicePerformed: "Air filter replacement",
          comments: "Replaced engine and cabin air filters.",
        },
      ],
    },
    {
      key: "sup-fusion-red",
      category: "Car",
      make: "Ford",
      model: "Fusion",
      year: 2020,
      vin: "3FA6P0HD1LR101006",
      purchasedDate: "2020-09-10",
      color: "Red",
      passengerCapacity: 5,
      licensePlateNumber: "OCSUP06",
      licensePlateExpirationMonth: 10,
      areaAssigned: "Support Central",
      status: "out_of_service",
      mileage: [
        { daysAgo: 45, currentMileage: 68940 },
        { daysAgo: 10, currentMileage: 69310 },
      ],
      services: [
        {
          daysAgo: 90,
          servicePerformed: "Brake service",
          comments: "Replaced rear brake pads and resurfaced rotors.",
        },
      ],
    },
    {
      key: "mnt-f150-darkblue",
      category: "Truck",
      make: "Ford",
      model: "F-150",
      year: 2023,
      vin: "1FTFW1E84PFB10107",
      purchasedDate: "2023-05-19",
      color: "Dark Blue",
      passengerCapacity: 5,
      licensePlateNumber: "OCMNT07",
      licensePlateExpirationMonth: 6,
      areaAssigned: "Maintenance",
      status: "available",
      mileage: [
        { daysAgo: 60, currentMileage: 24500 },
        { daysAgo: 2, currentMileage: 25980 },
      ],
      services: [
        {
          daysAgo: 25,
          servicePerformed: "Oil change",
          comments: "Standard oil change and fluid top-off.",
        },
      ],
    },
    {
      key: "mnt-f250-white",
      category: "Truck",
      make: "Ford",
      model: "F-250",
      year: 2021,
      vin: "1FT7W2B63MED10108",
      purchasedDate: "2021-11-02",
      color: "White",
      passengerCapacity: 6,
      licensePlateNumber: "OCMNT08",
      licensePlateExpirationMonth: 11,
      areaAssigned: "Maintenance",
      status: "in_repair",
      mileage: [
        { daysAgo: 55, currentMileage: 51200 },
        { daysAgo: 8, currentMileage: 52340 },
      ],
      services: [
        {
          daysAgo: 80,
          servicePerformed: "Wheel alignment",
          comments: "Front-end alignment after curb impact.",
        },
        {
          daysAgo: 15,
          servicePerformed: "Battery replacement",
          comments: "Installed new AGM heavy-duty battery.",
        },
      ],
    },
    {
      key: "ath-silverado-black",
      category: "Truck",
      make: "Chevrolet",
      model: "Silverado",
      year: 2022,
      vin: "1GCPYFED5NZ101009",
      purchasedDate: "2022-07-11",
      color: "Black",
      passengerCapacity: 5,
      licensePlateNumber: "OCATH09",
      licensePlateExpirationMonth: 7,
      areaAssigned: "Athletics",
      status: "available",
      mileage: [
        { daysAgo: 35, currentMileage: 33110 },
        { daysAgo: 5, currentMileage: 33980 },
      ],
      services: [
        {
          daysAgo: 35,
          servicePerformed: "Inspection",
          comments: "Tow hitch and trailer wiring verified.",
        },
      ],
    },
    {
      key: "mnt-carryall-green",
      category: "Golf Cart",
      make: "Club Car",
      model: "Carryall",
      year: 2023,
      vin: null,
      purchasedDate: "2023-03-08",
      color: "Forest Green",
      passengerCapacity: 2,
      licensePlateNumber: null,
      licensePlateExpirationMonth: null,
      areaAssigned: "Maintenance",
      status: "available",
      mileage: [{ daysAgo: 12, currentMileage: 640 }],
      services: [
        {
          daysAgo: 30,
          servicePerformed: "Inspection",
          comments: "Checked utility bed latch and battery water levels.",
        },
      ],
    },
    {
      key: "ath-villager-maroon",
      category: "Golf Cart",
      make: "Club Car",
      model: "Villager",
      year: 2022,
      vin: null,
      purchasedDate: "2022-09-14",
      color: "Maroon",
      passengerCapacity: 6,
      licensePlateNumber: null,
      licensePlateExpirationMonth: null,
      areaAssigned: "Athletics",
      status: "in_repair",
      mileage: [{ daysAgo: 9, currentMileage: 1120 }],
      services: [
        {
          daysAgo: 60,
          servicePerformed: "Tire replacement",
          comments: "Replaced both rear turf tires.",
        },
      ],
    },
    {
      key: "sup-drive2-ivory",
      category: "Golf Cart",
      make: "Yamaha",
      model: "Drive2",
      year: 2024,
      vin: null,
      purchasedDate: "2024-04-01",
      color: "Ivory",
      passengerCapacity: 4,
      licensePlateNumber: null,
      licensePlateExpirationMonth: null,
      areaAssigned: "Support Central",
      status: "available",
      mileage: [{ daysAgo: 5, currentMileage: 315 }],
      services: [
        {
          daysAgo: 14,
          servicePerformed: "Inspection",
          comments: "Campus tour cart safety check passed.",
        },
      ],
    },
  ];

  const byKey = new Map();
  for (const spec of vehicleSpecs) {
    const where = spec.vin
      ? { vin: spec.vin }
      : {
          category: spec.category,
          make: spec.make,
          model: spec.model,
          year: spec.year,
          areaAssigned: spec.areaAssigned,
        };

    const [vehicle] = await db.vehicle.findOrCreate({
      where,
      defaults: {
        category: spec.category,
        make: spec.make,
        model: spec.model,
        year: spec.year,
        vin: spec.vin,
        purchasedDate: spec.purchasedDate,
        color: spec.color,
        passengerCapacity: spec.passengerCapacity,
        licensePlateNumber: spec.licensePlateNumber,
        licensePlateExpirationMonth: spec.licensePlateExpirationMonth,
        areaAssigned: spec.areaAssigned,
        status: spec.status,
      },
    });
    byKey.set(spec.key, vehicle);

    for (const m of spec.mileage) {
      const entryDate = dateOnlyOffset(-m.daysAgo);
      const existingMileage = await db.mileageLog.findOne({
        where: { vehicleId: vehicle.id, entryDate, currentMileage: m.currentMileage },
      });
      if (!existingMileage) {
        await db.mileageLog.create({
          vehicleId: vehicle.id,
          entryDate,
          currentMileage: m.currentMileage,
        });
      }
    }

    for (const s of spec.services) {
      const entryDate = dateOnlyOffset(-s.daysAgo);
      const existingService = await db.serviceLog.findOne({
        where: {
          vehicleId: vehicle.id,
          entryDate,
          servicePerformed: s.servicePerformed,
        },
      });
      if (!existingService) {
        await db.serviceLog.create({
          vehicleId: vehicle.id,
          entryDate,
          servicePerformed: s.servicePerformed,
          comments: s.comments,
        });
      }
    }
  }

  return byKey;
}

async function createSeededReservation(spec) {
  const existing = await db.reservation.findOne({
    where: {
      destinationName: spec.destinationName,
      purpose: spec.purpose,
      areaName: spec.areaName,
    },
  });
  if (existing) {
    return existing;
  }

  const names = spec.vehicles.map((v) => vehicleDisplayName(v));
  const reservation = await db.reservation.create({
    requestorId: spec.requestor.id,
    status: spec.status,
    vehicleId: spec.vehicles[0].id,
    vehicleName: names.join(", "),
    destinationName: spec.destinationName,
    start: spec.start,
    end: spec.end,
    areaName: spec.areaName,
    purpose: spec.purpose,
    driverName: spec.driverName,
    driverEmail: spec.driverEmail,
    passengers: spec.passengers,
    denialReason: spec.denialReason ?? null,
    notes: spec.notes ?? null,
  });

  await db.reservationVehicle.bulkCreate(
    spec.vehicles.map((v, idx) => ({
      reservationId: reservation.id,
      vehicleId: v.id,
      vehicleName: names[idx],
    }))
  );

  return reservation;
}

async function ensureReservations(users, vehicles) {
  const sarah = users.get("sarah.jenkins@eagles.oc.edu");
  const marcus = users.get("marcus.reed@eagles.oc.edu");
  const emily = users.get("emily.chen@eagles.oc.edu");
  const david = users.get("david.patel@eagles.oc.edu");
  const rachel = users.get("rachel.brooks@eagles.oc.edu");

  const athTransitWhite = vehicles.get("ath-transit-white");
  const athTransitSilver = vehicles.get("ath-transit-silver");
  const athPacificaNavy = vehicles.get("ath-pacifica-navy");
  const supCamry = vehicles.get("sup-camry-charcoal");
  const athCrv = vehicles.get("ath-crv-blue");
  const supFusion = vehicles.get("sup-fusion-red");
  const mntF150 = vehicles.get("mnt-f150-darkblue");
  const mntF250 = vehicles.get("mnt-f250-white");
  const athSilverado = vehicles.get("ath-silverado-black");
  const mntCarryall = vehicles.get("mnt-carryall-green");
  const athVillager = vehicles.get("ath-villager-maroon");
  const supDrive2 = vehicles.get("sup-drive2-ivory");

  const weekSunOffset = startOfCurrentWeekSundayOffset();

  const specs = [
    // --- PENDING RESERVATIONS (urgency badges, health warnings, multi-vehicle, across areas) ---
    {
      key: "pending-past-start",
      requestor: marcus,
      status: "pending",
      vehicles: [athCrv],
      destinationName: "University of Central Oklahoma",
      start: hoursFromNow(-4),
      end: hoursFromNow(1),
      areaName: "Athletics",
      purpose: "JV scouting film pickup at UCO",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
      notes: "Submitted late — needs urgent review.",
    },
    {
      key: "pending-today-healthy",
      requestor: sarah,
      status: "pending",
      vehicles: [athTransitWhite],
      destinationName: "Paycom Center",
      start: hoursFromNow(3),
      end: hoursFromNow(7),
      areaName: "Athletics",
      purpose: "Basketball media day transport",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 10,
      notes: "Team equipment bags in rear cargo.",
    },
    {
      key: "pending-today-in-repair",
      requestor: david,
      status: "pending",
      vehicles: [athPacificaNavy],
      destinationName: "Will Rogers World Airport",
      start: hoursFromNow(4),
      end: hoursFromNow(6.5),
      areaName: "Athletics",
      purpose: "Visiting recruit airport pickup",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 4,
      notes: "Flight arrives at Gate B3.",
    },
    {
      key: "pending-tomorrow-support",
      requestor: emily,
      status: "pending",
      vehicles: [supDrive2],
      destinationName: "Gaylord University Center",
      start: localAt(1, 9, 0),
      end: localAt(1, 12, 30),
      areaName: "Support Central",
      purpose: "Admissions VIP campus tour",
      driverName: "Emily Chen",
      driverEmail: "emily.chen@eagles.oc.edu",
      passengers: 4,
      notes: "Pick up tour guests at Welcome Center.",
    },
    {
      key: "pending-tomorrow-multi",
      requestor: rachel,
      status: "pending",
      vehicles: [athTransitWhite, athCrv],
      destinationName: "Southern Nazarene University",
      start: localAt(1, 13, 30),
      end: localAt(1, 20, 0),
      areaName: "Athletics",
      purpose: "Track & field invitational team caravan",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 15,
      notes: "Two vehicles requested for athletes and coaching staff.",
    },
    {
      key: "pending-oos-car",
      requestor: david,
      status: "pending",
      vehicles: [supFusion],
      destinationName: "Oklahoma State Capitol",
      start: localAt(2, 8, 30),
      end: localAt(2, 13, 0),
      areaName: "Support Central",
      purpose: "Student government legislative visit",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 4,
      notes: "Needs reassignment — Fusion is out of service.",
    },
    {
      key: "pending-open-sr-truck",
      requestor: marcus,
      status: "pending",
      vehicles: [mntF150],
      destinationName: "Harding Fine Arts Academy",
      start: localAt(3, 10, 0),
      end: localAt(3, 15, 0),
      areaName: "Maintenance",
      purpose: "Stage lighting rig delivery",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
      notes: "Tie-down straps required.",
    },
    {
      key: "pending-later-this-week",
      requestor: sarah,
      status: "pending",
      vehicles: [athSilverado],
      destinationName: "Science Museum Oklahoma",
      start: localAt(4, 9, 0),
      end: localAt(4, 16, 0),
      areaName: "Athletics",
      purpose: "Intramural gear transport and event setup",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 3,
      notes: null,
    },
    {
      key: "pending-next-week-tulsa",
      requestor: emily,
      status: "pending",
      vehicles: [athTransitWhite],
      destinationName: "Oral Roberts University",
      start: localAt(8, 7, 30),
      end: localAt(8, 19, 30),
      areaName: "Athletics",
      purpose: "Cross-state exhibition tournament travel",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 11,
      notes: "Departing from Mabee Center lot.",
    },
    {
      key: "pending-next-week-support",
      requestor: rachel,
      status: "pending",
      vehicles: [supCamry],
      destinationName: "Will Rogers World Airport",
      start: localAt(10, 14, 0),
      end: localAt(10, 17, 30),
      areaName: "Support Central",
      purpose: "Chapel speaker arrival pickup",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 2,
      notes: "Confirm flight number morning of trip.",
    },

    // --- IN-PROGRESS RESERVATIONS (active right now) ---
    {
      key: "inprog-ath-van",
      requestor: marcus,
      status: "in_progress",
      vehicles: [athTransitSilver],
      destinationName: "Oral Roberts University",
      start: hoursFromNow(-2.5),
      end: hoursFromNow(3.5),
      areaName: "Athletics",
      purpose: "Men's tennis away match",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 9,
      notes: "Checked out with athletics keys #2.",
    },
    {
      key: "inprog-sup-camry",
      requestor: sarah,
      status: "in_progress",
      vehicles: [supCamry],
      destinationName: "Oklahoma State Capitol",
      start: hoursFromNow(-1.5),
      end: hoursFromNow(2),
      areaName: "Support Central",
      purpose: "Faculty senate policy briefing",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 3,
      notes: "Visitor parking pass in glovebox.",
    },

    // --- APPROVED RESERVATIONS (current week & next week, future) ---
    {
      key: "approved-week-1",
      requestor: emily,
      status: "approved",
      vehicles: [mntCarryall],
      destinationName: "Gaylord University Center",
      start: localAt(weekSunOffset + 2, 13, 0),
      end: localAt(weekSunOffset + 2, 16, 30),
      areaName: "Maintenance",
      purpose: "Campus audio/visual equipment move",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
      notes: "Approved by Maintenance lead.",
    },
    {
      key: "approved-week-2",
      requestor: david,
      status: "approved",
      vehicles: [athCrv],
      destinationName: "University of Central Oklahoma",
      start: localAt(weekSunOffset + 3, 10, 0),
      end: localAt(weekSunOffset + 3, 14, 30),
      areaName: "Athletics",
      purpose: "Athletic trainers symposium",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 4,
      notes: null,
    },
    {
      key: "approved-week-3",
      requestor: rachel,
      status: "approved",
      vehicles: [supCamry],
      destinationName: "Science Museum Oklahoma",
      start: localAt(weekSunOffset + 4, 9, 30),
      end: localAt(weekSunOffset + 4, 15, 0),
      areaName: "Support Central",
      purpose: "STEM outreach coordinator visit",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 3,
      notes: null,
    },
    {
      key: "approved-multiday-conference",
      requestor: sarah,
      status: "approved",
      vehicles: [athTransitSilver, athSilverado],
      destinationName: "Falls Creek Conference Center",
      start: localAt(weekSunOffset + 4, 8, 0),
      end: localAt(weekSunOffset + 6, 17, 0),
      areaName: "Athletics",
      purpose: "Student leadership & athletics retreat",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 16,
      notes: "Overnight retreat spanning Thursday through Saturday.",
    },
    {
      key: "approved-week-sat",
      requestor: emily,
      status: "approved",
      vehicles: [supDrive2],
      destinationName: "Gaylord University Center",
      start: localAt(weekSunOffset + 6, 8, 30),
      end: localAt(weekSunOffset + 6, 13, 0),
      areaName: "Support Central",
      purpose: "Saturday preview day shuttle",
      driverName: "Emily Chen",
      driverEmail: "emily.chen@eagles.oc.edu",
      passengers: 4,
      notes: "Loop between Welcome Center and Gaylord.",
    },
    {
      key: "approved-nextweek-mon",
      requestor: david,
      status: "approved",
      vehicles: [mntF150],
      destinationName: "Harding Fine Arts Academy",
      start: localAt(weekSunOffset + 8, 9, 0),
      end: localAt(weekSunOffset + 8, 12, 0),
      areaName: "Maintenance",
      purpose: "Community partnership supply drop-off",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
      notes: null,
    },
    {
      key: "approved-nextweek-wed",
      requestor: rachel,
      status: "approved",
      vehicles: [athCrv],
      destinationName: "Paycom Center",
      start: localAt(weekSunOffset + 10, 17, 0),
      end: localAt(weekSunOffset + 10, 22, 0),
      areaName: "Athletics",
      purpose: "Sports management practicum night",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 4,
      notes: "Credential pickup at media entrance.",
    },

    // --- COMPLETED RESERVATIONS (yesterday, earlier this week & last week) ---
    {
      key: "completed-sunday",
      requestor: sarah,
      status: "completed",
      vehicles: [athTransitWhite],
      destinationName: "Will Rogers World Airport",
      start: localAt(weekSunOffset, 13, 0),
      end: localAt(weekSunOffset, 16, 30),
      areaName: "Athletics",
      purpose: "Sunday team return shuttle",
      driverName: "Taylor Brooks",
      driverEmail: "athletics.admin@eagles.oc.edu",
      passengers: 11,
      notes: "Returned with rear AC blowing warm.",
    },
    {
      key: "completed-lastweek-mon",
      requestor: marcus,
      status: "completed",
      vehicles: [mntF150],
      destinationName: "Harding Fine Arts Academy",
      start: localAt(weekSunOffset - 6, 8, 30),
      end: localAt(weekSunOffset - 6, 12, 0),
      areaName: "Maintenance",
      purpose: "Facility tool and lumber run",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
      notes: "Wiper blade damaged by hail on return.",
    },
    {
      key: "completed-lastweek-tue",
      requestor: emily,
      status: "completed",
      vehicles: [supCamry],
      destinationName: "Oklahoma State Capitol",
      start: localAt(weekSunOffset - 5, 9, 0),
      end: localAt(weekSunOffset - 5, 14, 0),
      areaName: "Support Central",
      purpose: "Higher education summit",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 4,
      notes: "TPMS light came on near I-235 exit.",
    },
    {
      key: "completed-lastweek-wed",
      requestor: david,
      status: "completed",
      vehicles: [athPacificaNavy],
      destinationName: "Southern Nazarene University",
      start: localAt(weekSunOffset - 4, 15, 0),
      end: localAt(weekSunOffset - 4, 21, 0),
      areaName: "Athletics",
      purpose: "Volleyball coaching staff travel",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 6,
      notes: "Sliding door sensor acting up on arrival.",
    },
    {
      key: "completed-lastweek-thu",
      requestor: rachel,
      status: "completed",
      vehicles: [mntF250],
      destinationName: "Falls Creek Conference Center",
      start: localAt(weekSunOffset - 3, 7, 30),
      end: localAt(weekSunOffset - 3, 17, 30),
      areaName: "Maintenance",
      purpose: "Generator haul for winter camp prep",
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 3,
      notes: "Check engine code P0420 appeared on grade.",
    },
    {
      key: "completed-lastweek-fri",
      requestor: sarah,
      status: "completed",
      vehicles: [athVillager],
      destinationName: "Gaylord University Center",
      start: localAt(weekSunOffset - 2, 10, 0),
      end: localAt(weekSunOffset - 2, 15, 0),
      areaName: "Athletics",
      purpose: "Homecoming alumni field shuttle",
      driverName: "Emily Chen",
      driverEmail: "emily.chen@eagles.oc.edu",
      passengers: 5,
      notes: "Battery charge dropping faster than usual.",
    },
    {
      key: "completed-older-fusion",
      requestor: david,
      status: "completed",
      vehicles: [supFusion],
      destinationName: "Science Museum Oklahoma",
      start: localAt(-12, 9, 0),
      end: localAt(-12, 14, 0),
      areaName: "Support Central",
      purpose: "Education department field observation",
      driverName: "David Patel",
      driverEmail: "david.patel@eagles.oc.edu",
      passengers: 4,
      notes: "Transmission shuddered on acceleration.",
    },
    {
      key: "completed-older-crv",
      requestor: emily,
      status: "completed",
      vehicles: [athCrv],
      destinationName: "Paycom Center",
      start: localAt(-16, 11, 0),
      end: localAt(-16, 16, 0),
      areaName: "Athletics",
      purpose: "Tournament logistics coordination",
      driverName: "Sarah Jenkins",
      driverEmail: "sarah.jenkins@eagles.oc.edu",
      passengers: 3,
      notes: "Headlight bulb burned out during evening return.",
    },

    // --- DENIED & CANCELLED RESERVATIONS ---
    {
      key: "denied-sample",
      requestor: david,
      status: "denied",
      vehicles: [athTransitSilver],
      destinationName: "Oral Roberts University",
      start: localAt(weekSunOffset + 5, 8, 0),
      end: localAt(weekSunOffset + 5, 18, 0),
      areaName: "Athletics",
      purpose: "Club intramural away scrimmage",
      driverName: "Carlos Rivera",
      driverEmail: null,
      passengers: 12,
      denialReason: "Assigned driver approval is expired and vehicle is committed to conference retreat.",
      notes: null,
    },
    {
      key: "cancelled-sample",
      requestor: rachel,
      status: "cancelled",
      vehicles: [supDrive2],
      destinationName: "Gaylord University Center",
      start: localAt(weekSunOffset - 1, 9, 0),
      end: localAt(weekSunOffset - 1, 11, 0),
      areaName: "Support Central",
      purpose: "Outdoor prospective student tour",
      driverName: "Emily Chen",
      driverEmail: "emily.chen@eagles.oc.edu",
      passengers: 3,
      notes: "Cancelled due to morning rain.",
    },
  ];

  const byKey = new Map();
  for (const spec of specs) {
    const reservation = await createSeededReservation(spec);
    byKey.set(spec.key, reservation);
  }
  return byKey;
}

async function ensureServiceRequests(users, vehicles, reservations) {
  const maintUser = users.get("maint@eagles.oc.edu");
  const sarah = users.get("sarah.jenkins@eagles.oc.edu");
  const marcus = users.get("marcus.reed@eagles.oc.edu");
  const emily = users.get("emily.chen@eagles.oc.edu");
  const david = users.get("david.patel@eagles.oc.edu");
  const rachel = users.get("rachel.brooks@eagles.oc.edu");

  const srSpecs = [
    // Open requests on in_repair & out_of_service vehicles
    {
      vehicle: vehicles.get("ath-pacifica-navy"),
      reservation: reservations.get("completed-lastweek-wed"),
      requestor: david,
      request: "Power sliding door sensor fault",
      details: "Passenger-side sliding door beeps three times and refuses to latch automatically.",
      status: "open",
      notes: "Ordered replacement pinch-strip sensor; ETA Wednesday.",
    },
    {
      vehicle: vehicles.get("ath-pacifica-navy"),
      reservation: reservations.get("completed-lastweek-wed"),
      requestor: david,
      request: "Brake pad squeal on front axle",
      details: "Noticeable metallic squeal when braking below 20 mph.",
      status: "open",
      notes: "Will inspect rotor thickness while in bay for sliding door.",
    },
    {
      vehicle: vehicles.get("mnt-f250-white"),
      reservation: reservations.get("completed-lastweek-thu"),
      requestor: rachel,
      request: "Check engine light (P0420)",
      details: "CEL illuminated pulling uphill toward Falls Creek; slight power hesitation.",
      status: "open",
      notes: "Scheduled for exhaust & catalytic converter diagnostic.",
    },
    {
      vehicle: vehicles.get("ath-villager-maroon"),
      reservation: reservations.get("completed-lastweek-fri"),
      requestor: sarah,
      request: "Battery pack losing charge rapidly",
      details: "Cart dropped from 90% to 25% over 3 miles of light campus shuttling.",
      status: "open",
      notes: "Testing individual 8V cells on load tester.",
    },
    {
      vehicle: vehicles.get("sup-fusion-red"),
      reservation: reservations.get("completed-older-fusion"),
      requestor: david,
      request: "Transmission shudder on acceleration",
      details: "Strong vibration shifting from 2nd to 3rd gear; vehicle pulled from service.",
      status: "open",
      notes: "Awaiting transmission specialist quote before authorizing repair.",
    },
    {
      vehicle: vehicles.get("sup-fusion-red"),
      reservation: reservations.get("completed-older-fusion"),
      requestor: david,
      request: "Windshield crack on passenger side",
      details: "10-inch stress crack spreading from lower corner.",
      status: "open",
      notes: "Hold until transmission decision is finalized.",
    },

    // Open requests on AVAILABLE vehicles (great for testing "Open Requests" filter & Pending warning banner!)
    {
      vehicle: vehicles.get("ath-transit-white"),
      reservation: reservations.get("completed-sunday"),
      requestor: sarah,
      request: "Rear cabin AC blowing warm air",
      details: "Front vents are cold, but rear passenger vents blow ambient air.",
      status: "open",
      notes: "Checked fuses; likely rear blend door actuator.",
    },
    {
      vehicle: vehicles.get("mnt-f150-darkblue"),
      reservation: reservations.get("completed-lastweek-mon"),
      requestor: marcus,
      request: "Driver side wiper blade torn",
      details: "Rubber strip separated at tip during rain on return trip.",
      status: "open",
      notes: "Need 22-inch beam blade from shop stock.",
    },
    {
      vehicle: vehicles.get("sup-camry-charcoal"),
      reservation: reservations.get("completed-lastweek-tue"),
      requestor: emily,
      request: "Low tire pressure warning light",
      details: "Rear left tire read 27 PSI after highway trip.",
      status: "open",
      notes: null,
    },

    // Closed service requests (so Closed Service Requests accordion & Reopen button can be tested)
    {
      vehicle: vehicles.get("ath-crv-blue"),
      reservation: reservations.get("completed-older-crv"),
      requestor: emily,
      request: "Left low-beam headlight out",
      details: "Noticed left headlight dim/out returning from Paycom Center.",
      status: "closed",
      notes: "Replaced both H11 low-beam bulbs and verified aim.",
      closedAt: localAt(-14, 15, 30),
      closedById: maintUser?.id ?? null,
    },
    {
      vehicle: vehicles.get("ath-transit-white"),
      reservation: reservations.get("completed-sunday"),
      requestor: sarah,
      request: "Rear step trim loose",
      details: "Plastic step cover rattling on passenger sliding door.",
      status: "closed",
      notes: "Replaced 4 broken retainer clips.",
      closedAt: localAt(-1, 11, 0),
      closedById: maintUser?.id ?? null,
    },
    {
      vehicle: vehicles.get("mnt-f250-white"),
      reservation: reservations.get("completed-lastweek-thu"),
      requestor: rachel,
      request: "Slow crank on cold morning start",
      details: "Required two attempts to start at 7:15 AM.",
      status: "closed",
      notes: "Replaced failing battery and cleaned terminals.",
      closedAt: localAt(-15, 10, 15),
      closedById: maintUser?.id ?? null,
    },
  ];

  for (const spec of srSpecs) {
    if (!spec.vehicle || !spec.reservation || !spec.requestor) continue;
    const existing = await db.serviceRequest.findOne({
      where: {
        vehicleId: spec.vehicle.id,
        request: spec.request,
      },
    });
    if (!existing) {
      await db.serviceRequest.create({
        reservationId: spec.reservation.id,
        vehicleId: spec.vehicle.id,
        requestorId: spec.requestor.id,
        request: spec.request,
        details: spec.details,
        status: spec.status,
        notes: spec.notes,
        closedAt: spec.closedAt ?? null,
        closedById: spec.closedById ?? null,
      });
    }
  }
}

async function main() {
  await db.sequelize.authenticate();
  await db.sequelize.sync();
  await db.prepareAdminTypes();
  await db.backfillVehicleStatuses();
  await db.backfillServiceRequestColumns();

  const areas = await db.area.findAll();
  const areaByName = new Map(areas.map((a) => [a.name, a]));

  const users = await ensureUsers(areaByName);
  await ensureDestinations();
  await ensureDrivers();
  const vehicles = await ensureVehicles();
  const reservations = await ensureReservations(users, vehicles);
  await ensureServiceRequests(users, vehicles, reservations);

  const summary = {
    areas: await db.area.count(),
    users: await db.user.count(),
    destinations: await db.destination.count(),
    drivers: await db.driver.count(),
    vehicles: await db.vehicle.count(),
    mileageLogs: await db.mileageLog.count(),
    serviceLogs: await db.serviceLog.count(),
    reservations: await db.reservation.count(),
    reservationVehicles: await db.reservationVehicle.count(),
    serviceRequests: await db.serviceRequest.count(),
  };

  console.log("Database seed complete:", JSON.stringify(summary, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
