import { after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { config } from '../../src/config.js'

// Never use a development, staging or production database. Each suite gets
// an isolated PostgreSQL schema with its own accounts, sessions and fixtures.
export async function setup() {
  const url = new URL(config.databaseUrl)
  assert.equal(url.pathname, '/huanyu_channel_qa')
  const schema = 'qa_' + randomUUID().replaceAll('-', '')
  url.searchParams.set('options', '-c search_path=' + schema)
  config.databaseUrl = url.toString()
  process.env.SITE_SECRET = randomUUID()
  const { pool, closePool } = await import('../../src/db/pool.js')
  const { baseMigrationSql } = await import('../../src/db/migrate.js')
  const { consultationMigrationSql } = await import(
    '../../src/db/consultationsMigration.js'
  )
  const { channelMigrationSql } = await import('../../src/channel/migration.js')
  const { transact } = await import('../../src/channel/db.js')
  const { channelRoutes } = await import('../../src/channel/routes.js')
  const { registerPatientSubmissionRoutes } = await import(
    '../../src/routes/patientSubmissions.js'
  )
  const { action } = await import('../../src/channel/domain.js')
  const server = Fastify()
  await pool.query('CREATE SCHEMA ' + schema)
  after(async () => {
    try {
      await server.close()
      await pool.query('DROP SCHEMA ' + schema + ' CASCADE')
    } finally {
      await closePool()
    }
  })
  await pool.query(baseMigrationSql)
  await pool.query(consultationMigrationSql)
  await pool.query(channelMigrationSql)
  await pool.query(channelMigrationSql)
  await server.register(multipart)
  await registerPatientSubmissionRoutes(server)
  await server.register(channelRoutes)
  const pass = randomUUID()
  const root = { id: 'root', role: 'admin', name: 'ops', created: '' }
  const seed = () =>
    transact((db) =>
      action(db, root, 'user', {
        name: 'ops',
        email: 'admin@example.com',
        pass,
        role: 'admin',
      }),
    )
  const base = (await server.listen({ port: 0, host: '127.0.0.1' })) + '/api/'
  return { server, base, pool, transact, pass, seed, root, action }
}
