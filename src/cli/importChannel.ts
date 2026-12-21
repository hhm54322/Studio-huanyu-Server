import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { pool, closePool } from '../db/pool.js'
import { tables, type Kind } from '../channel/migration.js'
import { assert, ChannelError } from '../channel/db.js'

// Offline, one-time cutover. Only this tool reads SQLite. No application
// module opens or writes the old store and live session tokens never transfer.
export async function importChannel(path: string, apply = false) {
  const legacy = new DatabaseSync(path, { readOnly: true })
  try {
    legacy.exec('BEGIN')
    const integrity = legacy.prepare('PRAGMA quick_check').get()
    assert(integrity?.quick_check === 'ok', '旧库完整性检查未通过')
    const sql = await pool.connect()
    const counts: Record<string, number> = {}
    try {
      await sql.query('BEGIN')
      const targets = [
        ...Object.values(tables),
        'channel_requests',
        'channel_sessions',
        'channel_files',
        'channel_imports',
      ]
      await sql.query(
        'LOCK TABLE ' + targets.join(',') + ' IN SHARE ROW EXCLUSIVE MODE',
      )
      for (const name of targets) {
        const check = await sql.query('SELECT 1 FROM ' + name + ' LIMIT 1')
        assert(!check.rowCount, '渠道目标表已有数据，停止导入以免覆盖')
      }
      for (const row of legacy
        .prepare('SELECT id,kind,doc FROM records ORDER BY rowid')
        .iterate()) {
        const kind = String(row.kind) as Kind
        assert(Object.hasOwn(tables, kind), '旧库有未知记录类型')
        const doc = JSON.parse(String(row.doc))
        assert(doc.id === row.id, '旧记录 ID 不匹配')
        // The old site endpoint used the raw UUID prefix. Patient-created
        // tickets used a different number format without an internal hyphen.
        if (
          kind === 'ticket' &&
          doc.type === 'consult' &&
          doc.question === '来自独立站的咨询' &&
          /^C-[0-9a-f]{8}-[0-9a-f]$/.test(doc.number)
        )
          doc.source = 'website'
        if (kind === 'user')
          assert(
            /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(doc.secret),
            '账号密码格式不兼容',
          )
        await sql.query(
          'INSERT INTO ' + tables[kind] + ' (id,doc) VALUES ($1,$2)',
          [row.id, doc],
        )
        counts[kind] = (counts[kind] || 0) + 1
      }
      counts.files = 0
      for (const row of legacy
        .prepare('SELECT id,mime,data FROM files')
        .iterate()) {
        await sql.query(
          'INSERT INTO channel_files (id,mime,data) VALUES ($1,$2,$3)',
          [row.id, row.mime, row.data],
        )
        counts.files++
      }
      counts.requests = 0
      for (const row of legacy
        .prepare('SELECT uid,request,result FROM requests')
        .iterate()) {
        const result =
          row.uid === 'site' && row.result === 'ok'
            ? 'ok'
            : JSON.parse(String(row.result))
        await sql.query(
          'INSERT INTO channel_requests(uid,request,result) VALUES ($1,$2,$3)',
          [row.uid, row.request, JSON.stringify(result)],
        )
        counts.requests++
      }
      await sql.query('SET CONSTRAINTS ALL IMMEDIATE')
      const missing = await sql.query(`
        WITH refs AS (
          SELECT doc->>'file' AS id FROM channel_documents UNION ALL
          SELECT doc->>'file' FROM channel_commissions UNION ALL
          SELECT doc->>'file' FROM channel_payments UNION ALL
          SELECT jsonb_array_elements_text(doc->'proofs') FROM channel_payments
        )
        SELECT 1 FROM refs r WHERE r.id IS NOT NULL AND NOT EXISTS
          (SELECT 1 FROM channel_files f WHERE f.id=r.id::uuid) LIMIT 1`)
      assert(!missing.rowCount, '存在缺失的凭证或附件')
      await sql.query(
        "INSERT INTO channel_imports(source,counts) VALUES ('legacy-sqlite',$1)",
        [counts],
      )
      await sql.query(apply ? 'COMMIT' : 'ROLLBACK')
      return { applied: apply, counts }
    } catch (error) {
      await sql.query('ROLLBACK')
      throw error
    } finally {
      sql.release()
    }
  } finally {
    legacy.close()
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const [path, flag, ...rest] = process.argv.slice(2)
    assert(
      path && (!flag || flag === '--apply') && !rest.length,
      '用法：npm run channel:import -- <SQLite 备份路径> [--apply]',
    )
    console.log(await importChannel(path, flag === '--apply'))
  } catch (error: any) {
    // Never print a raw PostgreSQL error containing patient data.
    console.error(
      error instanceof ChannelError
        ? error.message
        : '导入失败，事务已回滚。请核对源文件和数据库配置。',
      error.code || '',
    )
    process.exitCode = 1
  } finally {
    await closePool()
  }
}
