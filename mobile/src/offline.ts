import * as SQLite from 'expo-sqlite';

export type QueuedAction = {
  clientActionId: string;
  path: string;
  body: string;
  fileUri: string | null;
  fileName: string | null;
  fileType: string | null;
  status: 'PENDING' | 'NEEDS_ATTENTION';
  lastError: string | null;
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function database() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('trailers-driver.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS driver_cache (
          cache_key TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pending_actions (
          client_action_id TEXT PRIMARY KEY NOT NULL,
          path TEXT NOT NULL,
          body TEXT NOT NULL,
          file_uri TEXT,
          file_name TEXT,
          file_type TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          created_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return databasePromise;
}

export async function saveCache<T>(key: string, value: T) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO driver_cache (cache_key, payload, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
    key,
    JSON.stringify(value),
    new Date().toISOString(),
  );
}

export async function readCache<T>(key: string): Promise<T | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ payload: string }>(
    'SELECT payload FROM driver_cache WHERE cache_key = ?',
    key,
  );
  return row ? JSON.parse(row.payload) as T : null;
}

export async function enqueueAction(action: {
  clientActionId: string;
  path: string;
  body: unknown;
  fileUri?: string;
  fileName?: string;
  fileType?: string;
}) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO pending_actions
      (client_action_id, path, body, file_uri, file_name, file_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    action.clientActionId,
    action.path,
    JSON.stringify(action.body),
    action.fileUri ?? null,
    action.fileName ?? null,
    action.fileType ?? null,
    new Date().toISOString(),
  );
}

export async function getQueuedActions() {
  const db = await database();
  const rows = await db.getAllAsync<{
    client_action_id: string;
    path: string;
    body: string;
    file_uri: string | null;
    file_name: string | null;
    file_type: string | null;
    status: 'PENDING' | 'NEEDS_ATTENTION';
    last_error: string | null;
  }>('SELECT * FROM pending_actions ORDER BY created_at, rowid');
  return rows.map((row): QueuedAction => ({
    clientActionId: row.client_action_id,
    path: row.path,
    body: row.body,
    fileUri: row.file_uri,
    fileName: row.file_name,
    fileType: row.file_type,
    status: row.status,
    lastError: row.last_error,
  }));
}

export async function completeQueuedAction(clientActionId: string) {
  const db = await database();
  await db.runAsync('DELETE FROM pending_actions WHERE client_action_id = ?', clientActionId);
}

export async function recordQueuedActionFailure(
  clientActionId: string,
  error: string,
  needsAttention: boolean,
) {
  const db = await database();
  await db.runAsync(
    `UPDATE pending_actions
     SET attempts = attempts + 1, last_error = ?, status = ?
     WHERE client_action_id = ?`,
    error.slice(0, 1000),
    needsAttention ? 'NEEDS_ATTENTION' : 'PENDING',
    clientActionId,
  );
}

export async function retryQueuedAction(clientActionId: string) {
  const db = await database();
  await db.runAsync(
    `UPDATE pending_actions SET status = 'PENDING', last_error = NULL
     WHERE client_action_id = ?`,
    clientActionId,
  );
}

export async function clearLocalData() {
  const db = await database();
  await db.execAsync('DELETE FROM driver_cache; DELETE FROM pending_actions;');
}
