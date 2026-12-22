import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { ExpertError } from '../expert/schema.js'

export const partnerSql = `
CREATE TABLE IF NOT EXISTS partner_sites(
 id text PRIMARY KEY, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, source text NOT NULL);
CREATE TABLE IF NOT EXISTS partner_people(
 id text PRIMARY KEY, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, source text NOT NULL);
CREATE TABLE IF NOT EXISTS partner_roles(
 id text PRIMARY KEY, person text NOT NULL REFERENCES partner_people(id), site text NOT NULL REFERENCES partner_sites(id),
 data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, source text NOT NULL, UNIQUE(person,site));
CREATE INDEX IF NOT EXISTS partner_roles_site ON partner_roles(site);
CREATE TABLE IF NOT EXISTS partner_imports(
 digest text PRIMARY KEY, imported_at timestamptz NOT NULL DEFAULT now(), counts jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS partner_evidence(
 id text PRIMARY KEY, role_id text NOT NULL REFERENCES partner_roles(id), kind text NOT NULL,
 url text NOT NULL, checked_at timestamptz NOT NULL, status text NOT NULL, facts jsonb NOT NULL,
 digest text NOT NULL, role_revision int NOT NULL, person_revision int NOT NULL, site_revision int NOT NULL);
`
type Db = Pick<PoolClient, 'query'>
const id = z.string().regex(/^[a-z0-9-]{1,50}$/)
const label = z.string().trim().min(1).max(250)
const note = z.string().trim().max(5000).default('')
const common = {
  active: z.boolean().default(true),
  cooperating: z.boolean().default(true),
  priority: z.number().int().min(0).max(2).default(0),
}
const site = z.object({
  ...common,
  name: label,
  alias: label,
  city: label,
  description: note,
  english: note,
  address: note,
  level: note,
  international: note,
  services: note,
})
const person = z.object({
  ...common,
  name: label,
  english: note,
  details: z
    .object({
      technique: note,
      publications: note,
      honours: note,
      profile: note,
    })
    .default({}),
})
const role = z.object({
  department: label,
  title: label,
  focus: z.string().trim().min(1).max(1500),
  active: z.boolean().default(true),
  origin: note,
})
const manifest = z.object({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  sites: z.array(site.extend({ id })).nonempty(),
  people: z.array(person.extend({ id })).nonempty(),
  roles: z.array(role.extend({ site: id, person: id })).nonempty(),
})
export const roleId = (person: string, site: string) => person + '-' + site
// Must run inside a transaction. Roster snapshots never silently overwrite operator changes.
export async function importDirectory(db: Db, input: unknown) {
  const m = manifest.parse(input)
  const counts = {
    sites: m.sites.length,
    people: m.people.length,
    roles: m.roles.length,
  }
  const insert = await db.query(
    'INSERT INTO partner_imports(digest,counts) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING digest',
    [m.digest, counts],
  )
  if (!insert.rows.length) return { inserted: false, counts }
  for (const group of ['sites', 'people', 'roles'] as const) {
    const rows = m[group].map((value) => {
      if ('site' in value) {
        const { person, site, ...data } = value
        return { id: roleId(person, site), person, site, data }
      }
      const { id, ...data } = value
      return { id, data }
    })
    const columns = group === 'roles' ? ',person,site' : ''
    await db.query(
      `INSERT INTO partner_${group}(id,data,source${columns})
 SELECT id,data,$2${columns} FROM jsonb_to_recordset($1::jsonb) x(id text,data jsonb,person text,site text)`,
      [JSON.stringify(rows), m.digest],
    )
  }
  return { inserted: true, counts }
}

const schemas = { sites: site, people: person, roles: role }
const edit = z
  .object({
    kind: z.enum(['sites', 'people', 'roles']),
    id: z
      .string()
      .regex(/^[a-z0-9-]{1,101}$/)
      .optional(),
    revision: z.number().int().positive().optional(),
    person: id.optional(),
    site: id.optional(),
    data: z.unknown(),
  })
  .strict()
export async function saveEntry(db: Db, actor: string, body: unknown) {
  const item = edit.parse(body)
  const data = schemas[item.kind].parse(item.data)
  const table = 'partner_' + item.kind
  let result
  if (item.id) {
    const version = z.number().int().positive().parse(item.revision)
    result = await db.query(
      `UPDATE ${table} SET data=$1,revision=revision+1 WHERE id=$2 AND revision=$3 RETURNING id,revision`,
      [data, item.id, version],
    )
    if (!result.rows.length)
      throw new ExpertError(
        409,
        'STALE_RECORD',
        '记录已更新，请重新载入后再编辑。',
      )
  } else if (item.kind === 'roles') {
    const person = id.parse(item.person),
      site = id.parse(item.site)
    result = await db.query(
      "INSERT INTO partner_roles(id,person,site,data,source) VALUES($1,$2,$3,$4,'admin') ON CONFLICT DO NOTHING RETURNING id,revision",
      [roleId(person, site), person, site, data],
    )
    if (!result.rows.length)
      throw new ExpertError(
        409,
        'DUPLICATE_ROLE',
        '该医生已有此院区的任职记录。',
      )
  } else {
    result = await db.query(
      `INSERT INTO ${table}(id,data,source) VALUES($1,$2,'admin') RETURNING id,revision`,
      [randomUUID(), data],
    )
  }
  const saved = result.rows[0]
  await db.query(
    "INSERT INTO expert_audit(actor_id,action,resource_id,metadata) VALUES($1,'partner_save',$2,$3)",
    [actor, saved.id, { kind: item.kind, revision: saved.revision }],
  )
  return saved
}
export async function directory(db: Db) {
  const [sites, people, roles, evidence] = await Promise.all([
    db.query("SELECT * FROM partner_sites ORDER BY data->>'alias',id"),
    db.query(
      "SELECT * FROM partner_people ORDER BY data->>'priority' DESC,data->>'name',id",
    ),
    db.query(
      "SELECT * FROM partner_roles ORDER BY site,data->>'department',id",
    ),
    db.query(
      `SELECT e.*, (e.role_revision=r.revision AND e.site_revision=s.revision AND e.person_revision=p.revision AND e.checked_at>now()-interval '30 days') AS current_revision FROM partner_evidence e JOIN partner_roles r ON r.id=e.role_id JOIN partner_people p ON p.id=r.person JOIN partner_sites s ON s.id=r.site`,
    ),
  ])
  return {
    sites: sites.rows,
    people: people.rows,
    roles: roles.rows,
    evidence: evidence.rows,
  }
}
