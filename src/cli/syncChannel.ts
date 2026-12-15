import { closePool, pool } from '../db/pool.js'

// Run as a single scheduled job. The API deduplicates retries by request_id.
async function sync() {
  const secret = process.env.CHANNEL_SYNC_SECRET
  const endpoint = new URL(process.env.CHANNEL_LEAD_URL || 'http://127.0.0.1:4791/api/site/leads')
  if (!secret || secret.length < 32 || (endpoint.protocol !== 'https:' && endpoint.hostname !== '127.0.0.1')) {
    throw Error('Missing CHANNEL_SYNC_SECRET or unsafe endpoint')
  }
  const { rows } = await pool.query(`
    SELECT id, request_id, name, contact, country, topic, channel_ref
    FROM consultation_submissions
    WHERE channel_ref IS NOT NULL AND channel_sync_at IS NULL AND channel_attempts < 12
      AND (channel_retry_at IS NULL OR channel_retry_at <= now())
    ORDER BY created_at LIMIT 50`)
  for (const row of rows) {
    let sent = false
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
        body: JSON.stringify({ eventId: row.request_id, ref: row.channel_ref, name: row.name,
          contact: row.contact, country: row.country || 'OTHER', need: row.topic || 'general' }),
      })
      sent = response.ok && (await response.json() as { accepted?: boolean }).accepted === true
    } catch { /* Retain failed submissions for retry without logging personal data. */ }
    await pool.query(`UPDATE consultation_submissions SET channel_sync_at = CASE WHEN $2 THEN now() END,
      channel_retry_at = now() + interval '5 minutes', channel_attempts = channel_attempts + 1
      WHERE id = $1 AND channel_sync_at IS NULL`, [row.id, sent])
    if (!sent) { console.warn('Channel sync pending', row.id); process.exitCode = 1 }
  }
}
sync().catch(() => { console.error('Channel sync failed'); process.exitCode = 1 }).finally(closePool)
