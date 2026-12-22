import { createHash } from 'node:crypto'

export const schedules = [
  'https://www.shca.org.cn/Home/menzhen/tx2/id/320',
  'https://www.shca.org.cn/Home/menzhen/expert2/id/319',
]
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const key = (name: string, clinic: string) => sha(JSON.stringify([name, clinic]))
type Row = [string, string[]]
type Index = { url: string; checkedAt: string; digest: string; rows: Row[] }
const validClinic = /^[\p{Script=Han}a-zA-Z0-9()（）、 /-]{1,48}$/u

// Parse the public page identically on the server and in the scheduled job.
// Use a row boundary even when an end tag is missing. No roster is needed.
export function indexSchedule(html: string): Row[] {
  if (!/<title[^>]*>\s*复旦大学附属肿瘤医院\s*<\/title>/i.test(html))
    throw Error('unexpected hospital')
  const index = new Map<string, Set<string>>()
  for (const row of html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .split(/<\/?tr\b[^>]*>/i)) {
    const dep = row.match(/<th\b[^>]*>([^<>]+)<\/th>/i)?.[1]?.trim()
    if (!dep || !validClinic.test(dep)) continue
    for (const hit of row.matchAll(/<a\b[^>]*>\s*([^<>]+?)\s*<\/a>/gi)) {
      const name = hit[1].trim()
      if (!name) continue
      if (!index.has(dep)) index.set(dep, new Set())
      index.get(dep)!.add(key(name, dep))
    }
  }
  if (!index.size) throw Error('empty schedule')
  return Array.from(index, ([dept, entries]) => [dept, [...entries].sort()])
}

export function lookupSchedule(rows: Row[], sections: Record<string, RegExp>) {
  const groups = rows.map(([dep, keys]) => ({ dep, keys: new Set(keys) }))
  return (p: { name: string; department: string }) => {
    const matches = groups.filter(({ dep, keys }) =>
      sections[p.department]?.test(dep) && keys.has(key(p.name, dep)),
    )
    return matches.length ? { clinic: matches.map(m => m.dep).join('、') } : null
  }
}

// Never extend the age of a source when it is read from the secondary job.
export function readIndex(raw: string, url: string, now = Date.now()): Index {
  const { index, checksum } = JSON.parse(raw)
  if (!index || checksum !== sha(JSON.stringify(index)) ||
      !schedules.includes(url) || index.url !== url ||
      !/^[a-f0-9]{64}$/.test(index.digest) || typeof index.checkedAt !== 'string')
    throw Error('schedule provenance mismatch')
  const time = Date.parse(index.checkedAt)
  if (!Number.isFinite(time) || time > now || now - time >= 6 * 3600000)
    throw Error('schedule expired')
  const rows = index.rows
  if (!Array.isArray(rows) || rows.length < 10 || rows.length > 300)
    throw Error('unexpected schedule size')
  const departments = new Set<string>()
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' ||
        !validClinic.test(row[0]) || departments.has(row[0]) ||
        !Array.isArray(row[1]) || !row[1].length || row[1].length > 500 ||
        !row[1].every((v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)))
      throw Error('invalid public schedule entry')
    departments.add(row[0])
  }
  return index
}

export function publishIndex(url: string, html: string, checkedAt: string) {
  const index = { url, checkedAt, digest: sha(html), rows: indexSchedule(html) }
  const raw = JSON.stringify({ index, checksum: sha(JSON.stringify(index)) }, null, 1)
  readIndex(raw, url)
  return raw + '\n'
}
