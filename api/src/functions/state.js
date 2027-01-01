import { app } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { getTableClient } from "../storage.js";

const partitionKey = "reset-shared-state-v1";
const legacyPartitionKey = "reset-task-status-v1";
const manifestKey = "manifest";
const chunkSize = 48 * 1024;
const maxStateBytes = 2 * 1024 * 1024;

async function getSnapshot(table) {
  let manifest;
  try {
    manifest = await table.getEntity(partitionKey, manifestKey);
  } catch (error) {
    if (error.statusCode !== 404) throw error;
    return null;
  }

  if (!Number.isInteger(manifest.chunkCount) || manifest.chunkCount < 1 || manifest.chunkCount > 64) {
    throw new Error("Shared state manifest is invalid");
  }
  const chunks = await Promise.all(
    Array.from({ length: manifest.chunkCount }, (_, index) =>
      table.getEntity(partitionKey, `${manifest.snapshotId}-${index}`)
    )
  );
  const encoded = chunks.map((chunk) => chunk.data).join("");
  const state = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  return { state, updatedAt: manifest.updatedAt, snapshotId: manifest.snapshotId };
}

app.http("getSharedState", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "state",
  handler: async () => {
    const table = await getTableClient();
    const snapshot = await getSnapshot(table);
    if (snapshot) return { jsonBody: snapshot };

    const legacyTasks = [];
    for await (const entity of table.listEntities({
      queryOptions: { filter: `PartitionKey eq '${legacyPartitionKey}'` }
    })) {
      legacyTasks.push({
        id: entity.rowKey,
        status: entity.status,
        progress: entity.progress ?? 0,
        archived: entity.archived ?? false,
        updatedAt: entity.updatedAt
      });
    }
    return { jsonBody: { state: null, legacyTasks } };
  }
});

app.http("saveSharedState", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "state",
  handler: async (request) => {
    let body;
    try {
      body = await request.json();
    } catch {
      return { status: 400, jsonBody: { error: "Corps JSON invalide" } };
    }
    if (!body?.state || typeof body.state !== "object" || Array.isArray(body.state) || !Array.isArray(body.state.actions)) {
      return { status: 400, jsonBody: { error: "État partagé invalide" } };
    }

    const serialized = JSON.stringify(body.state);
    if (Buffer.byteLength(serialized, "utf8") > maxStateBytes) {
      return { status: 413, jsonBody: { error: "État partagé trop volumineux" } };
    }

    const encoded = Buffer.from(serialized, "utf8").toString("base64");
    const chunks = encoded.match(new RegExp(`.{1,${chunkSize}}`, "g")) ?? [""];
    const snapshotId = randomUUID();
    const now = new Date().toISOString();
    const table = await getTableClient();

    await Promise.all(chunks.map((data, index) =>
      table.upsertEntity({
        partitionKey,
        rowKey: `${snapshotId}-${index}`,
        data,
        updatedAt: now
      }, "Replace")
    ));
    await table.upsertEntity({
      partitionKey,
      rowKey: manifestKey,
      snapshotId,
      chunkCount: chunks.length,
      updatedAt: now
    }, "Replace");

    return { jsonBody: { state: body.state, updatedAt: now, snapshotId } };
  }
});
