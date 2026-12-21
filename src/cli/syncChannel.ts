import { closePool, pool } from '../db/pool.js'
import { transact } from '../channel/db.js'
import { linkConsultation } from '../channel/site.js'

// Replay previously unsent referrals in bounded batches, without network calls.
try {
  const { rows } = await pool.query(`SELECT id FROM consultation_submissions
    WHERE channel_ref IS NOT NULL AND channel_sync_at IS NULL
      AND (channel_retry_at IS NULL OR channel_retry_at<=now())
    ORDER BY channel_attempts, created_at LIMIT 50`)
  let linked = 0
  for (const { id } of rows) {
    const ok = await transact(async (db) => {
      if (await linkConsultation(db, id)) return true
      await db.sql.query(
        `UPDATE consultation_submissions SET channel_attempts=channel_attempts+1,
        channel_retry_at=now()+interval '5 minutes' WHERE id=$1 AND channel_sync_at IS NULL`,
        [id],
      )
      return false
    })
    if (ok) linked++
  }
  console.log({ processed: rows.length, linked })
} finally {
  await closePool()
}
