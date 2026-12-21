import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setup } from './setup.js'

const { pool, transact, pass } = await setup()
const { importChannel } = await import('../../src/cli/importChannel.js')
const { password } = await import('../../src/channel/db.js')
test('SQLite 预检、完整导入、重复保护、凭证字节和失效会话', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'huanyu-import-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'legacy.db')
  const old = new DatabaseSync(file)
  const id = randomUUID(),
    patient = randomUUID(),
    proof = randomUUID(),
    order = randomUUID()
  const bytes = Buffer.from('%PDF-1.4\n%%EOF')
  old.exec(`
    CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT,doc TEXT);
    CREATE TABLE sessions(token TEXT PRIMARY KEY,uid TEXT,expires INTEGER);
    CREATE TABLE files(id TEXT PRIMARY KEY,mime TEXT,data BLOB);
    CREATE TABLE requests(uid TEXT,request TEXT,result TEXT,PRIMARY KEY(uid,request));
    INSERT INTO requests VALUES ('site','website-event','ok');
  `)
  old
    .prepare('INSERT INTO sessions VALUES (?,?,?)')
    .run('old-session', id, Date.now() + 10000)
  const insert = (kind: string, doc: any) =>
    old
      .prepare('INSERT INTO records VALUES (?,?,?)')
      .run(doc.id, kind, JSON.stringify(doc))
  insert('user', {
    id,
    email: 'legacy@qa.test',
    role: 'patient',
    patient,
    secret: await password(pass),
    active: true,
  })
  insert('order', { id: order, patient, number: 'A' })
  insert('patient', { id: patient, key: 'legacy@qa.test' })
  for (const number of ['C-ac3d97ee-3', 'C-AC3D97EE327'])
    insert('ticket', {
      id: randomUUID(),
      type: 'consult',
      patient,
      number,
      question: '来自独立站的咨询',
    })
  insert('payment', {
    id: randomUUID(),
    order,
    ref: 'A',
    file: proof,
    proofs: [proof],
  })
  await assert.rejects(importChannel(file, true), /凭证/)
  assert.equal((await pool.query('SELECT id FROM channel_orders')).rowCount, 0)
  old
    .prepare('INSERT INTO files VALUES (?,?,?)')
    .run(proof, 'application/pdf', bytes)
  old.close()
  assert.equal((await importChannel(file)).applied, false)
  assert.equal(
    (await pool.query('SELECT id FROM channel_accounts')).rowCount,
    0,
  )
  const imported = await importChannel(file, true)
  assert.equal(imported.counts.files, 1)
  const tickets = await transact((db) => db.all('ticket'), true)
  assert.equal(tickets[0].source, undefined)
  assert.equal(tickets[1].source, 'website')
  assert.deepEqual(
    (await pool.query('SELECT data FROM channel_files')).rows[0].data,
    bytes,
  )
  assert.equal(
    (await pool.query('SELECT uid FROM channel_sessions')).rowCount,
    0,
  )
  assert.equal(
    (await transact((db) => db.authenticate('legacy@qa.test', pass))).patient,
    patient,
  )
  assert.equal(
    (await pool.query('SELECT result FROM channel_requests')).rows[0].result,
    'ok',
  )
  await assert.rejects(importChannel(file, true), /已有数据/)
})
