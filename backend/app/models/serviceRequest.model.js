export default (sequelize, Sequelize) => {
  const ServiceRequest = sequelize.define(
    "serviceRequest",
    {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      reservationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      vehicleId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      requestorId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      request: {
        type: Sequelize.STRING(120),
        allowNull: false,
      },
      details: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
    },
    {
      tableName: "service_requests",
      timestamps: true,
      updatedAt: false,
    }
  );

  return ServiceRequest;
};
