import { app } from "@azure/functions";
import { TableClient } from "@azure/data-tables";

const tableName = "closeoutmonitoringdata";
const partitionKey = "reset-task-status-v1";
const allowedStatuses = new Set([
  "planifie",
  "en_cours",
  "en_retard",
  "cloture",
  "complet",
  "annule"
]);

function getPrincipal(request) {
  const encoded = request.headers.get("x-ms-client-principal");
  if (!encoded) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

function authorize(request, editorOnly = false) {
  const principal = getPrincipal(request);
  const roles = principal?.userRoles ?? [];
  if (!roles.includes("authenticated")) return { status: 401 };

  if (editorOnly) {
    const allowedEditors = new Set(
      (process.env.EDITOR_EMAILS ?? "")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    );
    const email = (principal.userDetails ?? "").trim().toLowerCase();
    if (!email || !allowedEditors.has(email)) return { status: 403 };
  }

  return { principal };
}

function getTableClient() {
  const connectionString = process.env.TABLES_CONNECTION_STRING;
  if (!connectionString) throw new Error("TABLES_CONNECTION_STRING is not configured");
  return TableClient.fromConnectionString(connectionString, tableName);
}

app.http("getTaskStatuses", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "tasks",
  handler: async (request) => {
    const access = authorize(request);
    if (access.status) return { status: access.status };

    const table = getTableClient();
    const statuses = [];
    for await (const entity of table.listEntities({
      queryOptions: { filter: `PartitionKey eq '${partitionKey}'` }
    })) {
      statuses.push({
        id: entity.rowKey,
        status: entity.status,
        archived: entity.archived ?? false,
        updatedAt: entity.updatedAt,
        updatedBy: entity.updatedBy
      });
    }
    return { jsonBody: statuses };
  }
});

app.http("updateTaskStatus", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "tasks/{id}",
  handler: async (request, context) => {
    const access = authorize(request, true);
    if (access.status) return { status: access.status };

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
    if (!body || typeof body !== "object" || !allowedStatuses.has(body.status)) {
      return { status: 400, jsonBody: { error: "Statut invalide" } };
    }
    if (body.archived !== undefined && typeof body.archived !== "boolean") {
      return { status: 400, jsonBody: { error: "Valeur archived invalide" } };
    }

    const table = getTableClient();
    const now = new Date().toISOString();
    const updatedBy = access.principal.userDetails || access.principal.userId;
    let current;
    try {
      current = await table.getEntity(partitionKey, id);
    } catch (error) {
      if (error.statusCode !== 404) throw error;
    }

    const updated = {
      partitionKey,
      rowKey: id,
      status: body.status,
      archived: body.archived ?? current?.archived ?? false,
      updatedAt: now,
      updatedBy
    };

    try {
      if (current) {
        await table.updateEntity(
          { ...current, ...updated },
          "Merge",
          { etag: current.etag, matchConditions: "IfNotModified" }
        );
      } else {
        await table.createEntity(updated);
      }
    } catch (error) {
      if (error.statusCode === 409 || error.statusCode === 412) {
        return { status: 409, jsonBody: { error: "La tâche a été modifiée par un autre utilisateur; rechargez les données." } };
      }
      context.error("Échec de l'enregistrement du statut", error);
      throw error;
    }

    return { jsonBody: { id, ...updated } };
  }
});
