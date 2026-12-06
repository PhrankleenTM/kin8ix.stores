import { pool } from "../config/db.js";
import { logger } from "../utils/logger.js";

/**
 * Write an activity_log row for every admin write action.
 * Never throws into the caller: logging failure must not break the action.
 */
export async function writeActivity({ actorId, action, entity, entityId, summary }) {
  try {
    await pool.query(
      `INSERT INTO activity_log (actor_id, action, entity, entity_id, summary)
       VALUES ($1, $2, $3, $4, $5)`,
      [actorId || null, action, entity || null, entityId || null, summary || null]
    );
  } catch (err) {
    logger.error({ err }, "Failed to write activity log");
  }
}
