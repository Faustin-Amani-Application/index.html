import { app } from "@azure/functions";
import { TableClient, TableServiceClient } from "@azure/data-tables";

const tableName = "closeoutmonitoringdata";
const partitionKey = "reset-task-status-v1";
const allowedStatuses = new Set([
  "planifie",
  "en_cours",
  "en_bonne_voie",
  "approbation_attente",
  "en_retard",
  "anticipe",
  "cloture",
  "complet",
  "annule"
]);

let tableClientPromise;

function getTableClient() {
  const connectionString = process.env.TABLES_CONNECTION_STRING;
  if (!connectionString) throw new Error("TABLES_CONNECTION_STRING is not configured");
  if (!tableClientPromise) {
    const initialization = async () => {
      const tables = TableServiceClient.fromConnectionString(connectionString);
      await tables.createTable(tableName);
      return TableClient.fromConnectionString(connectionString, tableName);
    };
    tableClientPromise = initialization().catch((error) => {
      tableClientPromise = undefined;
      throw error;
    });
  }
  return tableClientPromise;
}

function isValidTask(task) {
  return (
    task &&
    typeof task === "object" &&
    /^[A-Za-z0-9_-]{1,128}$/.test(task.id ?? "") &&
    allowedStatuses.has(task.status) &&
    typeof task.progress === "number" &&
    Number.isFinite(task.progress) &&
    task.progress >= 0 &&
    task.progress <= 100 &&
    typeof task.archived === "boolean"
  );
}

function taskEntity(entity) {
  return {
    id: entity.rowKey,
    status: entity.status,
    progress: entity.progress ?? 0,
    archived: entity.archived ?? false,
    updatedAt: entity.updatedAt,
    updatedBy: entity.updatedBy
  };
}

app.http("getTaskStatuses", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "tasks",
  handler: async (request) => {
    const table = await getTableClient();
    const statuses = [];
    for await (const entity of table.listEntities({
      queryOptions: { filter: `PartitionKey eq '${partitionKey}'` }
    })) {
      statuses.push(taskEntity(entity));
    }
    return { jsonBody: statuses };
  }
});

app.http("saveTaskStatuses", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "tasks",
  handler: async (request) => {
    let body;
    try {
      body = await request.json();
    } catch {
      return { status: 400, jsonBody: { error: "Corps JSON invalide" } };
    }
    if (!Array.isArray(body?.tasks) || body.tasks.length > 1000 || !body.tasks.every(isValidTask)) {
      return { status: 400, jsonBody: { error: "Liste de statuts invalide" } };
    }

    const table = await getTableClient();
    const now = new Date().toISOString();
    await Promise.all(body.tasks.map((task) =>
      table.upsertEntity({
        partitionKey,
        rowKey: task.id,
        status: task.status,
        progress: task.progress,
        archived: task.archived,
        updatedAt: now,
        updatedBy: "anonymous"
      }, "Replace")
    ));
    return { jsonBody: { saved: body.tasks.length, updatedAt: now } };
  }
});

app.http("updateTaskStatus", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "tasks/{id}",
  handler: async (request, context) => {
    const id = request.params.id;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id ?? "")) {
      return { status: 400, jsonBody: { error: "Identifiant de tâche invalide" } };
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return { status: 400, jsonBody: { error: "Corps JSON invalide" } };
    }
    if (!isValidTask({ id, ...body, progress: body?.progress ?? 0, archived: body?.archived ?? false })) {
      return { status: 400, jsonBody: { error: "Statut ou avancement invalide" } };
    }

    const table = await getTableClient();
    const now = new Date().toISOString();
    const updated = {
      partitionKey,
      rowKey: id,
      status: body.status,
      progress: body.progress ?? 0,
      archived: body.archived ?? false,
      updatedAt: now,
      updatedBy: "anonymous"
    };

    try {
      await table.upsertEntity(updated, "Replace");
    } catch (error) {
      context.error("Échec de l'enregistrement du statut", error);
      throw error;
    }

    return { jsonBody: taskEntity({ rowKey: id, ...updated }) };
  }
});
