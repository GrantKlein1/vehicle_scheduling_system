import db from "../models/index.js";

export async function getAdminSchedule(_req, res, next) {
  try {
    const vehicles = await db.vehicle.findAll({
      include: [
        { model: db.mileageLog, as: "mileageLogs" },
        { model: db.serviceLog, as: "serviceLogs" },
      ],
    });

    return res.status(200).json({
      vehicles,
      schedules: vehicles.map((v) => ({
        vehicleId: v.id,
        vehicle: v,
        mileageLogs: v.mileageLogs ?? [],
        serviceLogs: v.serviceLogs ?? [],
      })),
    });
  } catch (err) {
    return next(err);
  }
}