export default (sequelize, Sequelize) => {
  const ReservationVehicle = sequelize.define(
    "reservationVehicle",
    {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      reservationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "reservations",
          key: "id",
        },
      },
      vehicleId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "vehicles",
          key: "id",
        },
      },
      vehicleName: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
    },
    {
      tableName: "reservation_vehicles",
      timestamps: false,
      indexes: [
        {
          unique: true,
          fields: ["reservationId", "vehicleId"],
        },
      ],
    }
  );

  return ReservationVehicle;
};
