import pg from "pg";
import { env, isProd } from "./env.js";
import { logger } from "../utils/logger.js";

const { Pool } = pg;

/**
 * Postgres pool. Works against a local Postgres server or Neon. Local installs
 * usually have no TLS; Neon requires it. DATABASE_SSL=auto keeps TLS in
 * production and plain connections elsewhere.
 */
function sslConfig() {
  if (env.DATABASE_SSL === "disable") return false;
  if (env.DATABASE_SSL === "require") return { rejectUnauthorized: false };
  return isProd ? { rejectUnauthorized: false } : undefined;
}

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 15_000,
  idleTimeoutMillis: 30_000,
  max: 10,
  ssl: sslConfig(),
});

pool.on("error", (err) => {
  logger.error({ err }, "Unexpected Postgres pool error");
});

/**
 * Run a query with parameterized placeholders only.
 * @param {string} text SQL text with $1, $2 placeholders
 * @param {unknown[]} [params]
 */
export async function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Retry the very first connection once so a sleeping Neon compute wakes up.
 */
export async function ensureConnection() {
  try {
    await pool.query("SELECT 1");
  } catch (err) {
    logger.warn({ err }, "First DB connection failed, retrying once");
    await pool.query("SELECT 1");
  }
}

/**
 * Execute a callback inside a single BEGIN/COMMIT transaction on one client.
 * Rolls back on any thrown error and always releases the client.
 * @template T
 * @param {(client: pg.PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      logger.error({ err: rollbackErr }, "Rollback failed");
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
