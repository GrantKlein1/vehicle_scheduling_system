export default (sequelize, Sequelize) => {
  const ReservationDriver = sequelize.define(
    "reservationDriver",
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
      driverId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "drivers",
          key: "id",
        },
      },
      driverName: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      driverEmail: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
    },
    {
      tableName: "reservation_drivers",
      timestamps: false,
      indexes: [
        {
          unique: true,
          fields: ["reservationId", "driverId"],
        },
      ],
    }
  );

  return ReservationDriver;
};
