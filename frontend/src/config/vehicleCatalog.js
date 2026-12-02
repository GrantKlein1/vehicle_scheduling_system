import catalogData from "./vehicleCatalog.data.json";

export const VEHICLE_CATEGORIES = ["Golf Cart", "Truck", "Car", "Van"];

export const AREA_OPTIONS = ["Athletics", "Support Central", "Maintenance"];

export const SERVICE_OPTIONS = [
  "Repair",
  "Oil change",
  "Tire replacement",
  "Tire rotation",
  "Brake service",
  "Battery replacement",
  "Inspection",
  "Air filter replacement",
  "Wheel alignment",
  "Wiper replacement",
];

export const EXPIRATION_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function makesForCategory(category) {
  const byMake = catalogData.categories[category];
  if (!byMake) {
    return [];
  }
  return Object.keys(byMake).sort((a, b) => a.localeCompare(b));
}

export function modelsForMake(category, make) {
  const models = catalogData.categories[category]?.[make];
  if (!models) {
    return [];
  }
  return [...models];
}