import { TableClient, TableServiceClient } from "@azure/data-tables";

const tableName = "closeoutmonitoringdata";

let tableClientPromise;

export function getTableClient() {
  const connectionString = process.env.TABLES_CONNECTION_STRING;
  if (!connectionString) throw new Error("TABLES_CONNECTION_STRING is not configured");
  if (!tableClientPromise) {
    const initialization = async () => {
      const tables = TableServiceClient.fromConnectionString(connectionString);
      try {
        await tables.createTable(tableName);
      } catch (error) {
        if (error.statusCode !== 409 && error.code !== "TableAlreadyExists") throw error;
      }
      return TableClient.fromConnectionString(connectionString, tableName);
    };
    tableClientPromise = initialization().catch((error) => {
      tableClientPromise = undefined;
      throw error;
    });
  }
  return tableClientPromise;
}
