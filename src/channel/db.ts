import {
  randomUUID,
  randomBytes,
  scrypt,
  timingSafeEqual,
  createHash,
} from 'node:crypto'
import { promisify } from 'node:util'
import type { PoolClient } from 'pg'
import { pool } from '../db/pool.js'
import { tables, type Kind } from './migration.js'

export type Row = { id: string; created: string; [key: string]: any }
export class ChannelError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
export function assert(ok: unknown, msg = '无权执行该操作'): asserts ok {
  if (!ok) throw new ChannelError(msg)
}
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const derive = promisify(scrypt)
export async function password(
  raw: string,
  salt = randomBytes(16).toString('hex'),
) {
  return salt + ':' + ((await derive(raw, salt, 64)) as Buffer).toString('hex')
}
export function publicUser({ secret, ...rest }: Row) {
  return rest
}

function table(kind: Kind) {
  assert(Object.hasOwn(tables, kind), '未知记录类型')
  return tables[kind]
}
export class Store {
  constructor(readonly sql: PoolClient) {}
  async all(kind: Kind, limit?: number): Promise<Row[]> {
    const { rows } = await this.sql.query(
      `SELECT doc FROM ${table(kind)} ORDER BY seq DESC LIMIT $1`,
      [limit ?? null],
    )
    return rows.map((x) => x.doc)
  }
  async byPatients(
    kind: 'ticket' | 'meeting' | 'document' | 'refund' | 'order',
    ids: string[],
  ): Promise<Row[]> {
    if (!ids.length) return []
    const { rows } = await this.sql.query(
      `SELECT doc FROM ${table(kind)} WHERE patient_id=ANY($1::uuid[]) ORDER BY seq DESC`,
      [ids],
    )
    return rows.map((x) => x.doc)
  }
  async get(kind: Kind, id: string): Promise<Row> {
    const { rows } = await this.sql.query(
      `SELECT doc FROM ${table(kind)} WHERE id=$1`,
      [id],
    )
    assert(rows[0], '记录不存在')
    return rows[0].doc
  }
  async save(kind: Kind, obj: Record<string, any>): Promise<Row> {
    const doc = { id: randomUUID(), created: new Date().toISOString(), ...obj }
    await this.sql.query(
      `INSERT INTO ${table(kind)} (id,doc) VALUES ($1,$2)
      ON CONFLICT(id) DO UPDATE SET doc=excluded.doc`,
      [doc.id, doc],
    )
    return doc
  }
  async patientFor(key: string): Promise<Row | undefined> {
    const { rows } = await this.sql.query(
      "SELECT doc FROM channel_patients WHERE doc->>'key'=$1",
      [key],
    )
    return rows[0]?.doc
  }
  async forTeam(
    kind: 'patient' | 'commission',
    partner: string,
  ): Promise<Row[]> {
    const { rows } = await this.sql.query(
      `SELECT doc FROM ${table(kind)} WHERE partner_id=$1 ORDER BY seq DESC`,
      [partner],
    )
    return rows.map((x) => x.doc)
  }
  async assignedPatients(user: Row): Promise<Row[]> {
    if (user.role === 'admin' || user.role === 'finance')
      return this.all('patient')
    if (user.role === 'partner') return this.forTeam('patient', user.partner)
    if (user.role === 'service') {
      const { rows } = await this.sql.query(
        "SELECT doc FROM channel_patients WHERE (doc->'owners') ? $1 ORDER BY seq DESC",
        [user.id],
      )
      return rows.map((x) => x.doc)
    }
    if (user.role === 'guide') {
      const { rows } = await this.sql.query(
        `SELECT p.doc FROM channel_patients p WHERE EXISTS (
        SELECT 1 FROM channel_orders o WHERE o.patient_id=p.id AND o.doc->'tasks' @> $1::jsonb
      ) ORDER BY p.seq DESC`,
        [JSON.stringify([{ owner: user.id }])],
      )
      return rows.map((x) => x.doc)
    }
    return []
  }
  async accountDirectory(admin: boolean): Promise<Row[]> {
    const { rows } = await this.sql.query(
      `SELECT doc-'secret' AS doc FROM channel_accounts
      WHERE $1 OR doc->>'role' IN ('admin','guide','service') ORDER BY seq DESC`,
      [admin],
    )
    return rows.map((x) => x.doc)
  }
  async revoke(uid: string) {
    await this.sql.query('DELETE FROM channel_sessions WHERE uid=$1', [uid])
    await this.sql.query('DELETE FROM portal_sessions WHERE uid=$1', [uid])
  }
  async authenticate(email: string, pass: string): Promise<Row> {
    const { rows } = await this.sql.query(
      "SELECT doc FROM channel_accounts WHERE lower(doc->>'email')=$1",
      [email.toLowerCase()],
    )
    const u = rows[0]?.doc
    const stored = u?.secret || '0'.repeat(32) + ':' + '0'.repeat(128)
    const valid = timingSafeEqual(
      Buffer.from(stored),
      Buffer.from(await password(pass, stored.split(':')[0])),
    )
    assert(valid && u?.secret && u.active, '账号或密码错误')
    return u
  }
  async file(id: string, mime: string, bytes: Buffer) {
    await this.sql.query(
      'INSERT INTO channel_files(id,mime,data) VALUES ($1,$2,$3)',
      [id, mime, bytes],
    )
  }
  // Claim the key before executing a mutation. A rollback also releases the claim.
  async once<T>(uid: string, key: string, fn: () => Promise<T>): Promise<T> {
    const inserted = await this.sql.query(
      "INSERT INTO channel_requests(uid,request,result) VALUES ($1,$2,'null') ON CONFLICT DO NOTHING",
      [uid, key],
    )
    if (!inserted.rowCount) {
      const { rows } = await this.sql.query(
        'SELECT result FROM channel_requests WHERE uid=$1 AND request=$2',
        [uid, key],
      )
      return rows[0].result
    }
    const result = await fn()
    await this.sql.query(
      'UPDATE channel_requests SET result=$3 WHERE uid=$1 AND request=$2',
      [uid, key, JSON.stringify(result)],
    )
    return result
  }
}

// All reads and writes in a business action use the same pooled connection.
// On concurrent edits rerun the checks against current balances and permissions.
export async function transact<T>(
  fn: (db: Store) => Promise<T>,
  readOnly = false,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const client = await pool.connect()
    try {
      await client.query(
        readOnly
          ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'
          : 'BEGIN ISOLATION LEVEL SERIALIZABLE',
      )
      const value = await fn(new Store(client))
      await client.query('COMMIT')
      return value
    } catch (error: any) {
      await client.query('ROLLBACK')
      const conflict =
        error.code === '23505' && ['channel_contact', 'channel_login'].includes(error.constraint)
      if (
        attempt >= 4 ||
        !(conflict || ['40001', '40P01'].includes(error.code))
      )
        throw error
    } finally {
      client.release()
    }
  }
}
