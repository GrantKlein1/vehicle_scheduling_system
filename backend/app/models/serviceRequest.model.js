export const SERVICE_REQUEST_STATUSES = ["open", "closed"];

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
      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "open",
        validate: {
          isIn: [SERVICE_REQUEST_STATUSES],
        },
      },
      notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      closedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      closedById: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "users",
          key: "id",
        },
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
