import { createHash } from 'node:crypto'
import {
  sources,
  sourceIds,
  readTariffs,
  type SourceId,
  type Evidence,
} from './catalog.js'
type RecordRow = Evidence['records'][number]
const cache = new Map<
  SourceId,
  { until: number; value: Promise<RecordRow | null> }
>()
export async function download(id: SourceId): Promise<RecordRow | null> {
  const s = sources[id]
  const r = await fetch(s.url, {
    headers: {
      'User-Agent': 'Huanyu-Public-Tariff-Check/1.0',
      Accept: id === 'bj' ? 'application/pdf' : 'text/html',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (!r.ok || !r.body) throw Error('Source unavailable')
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const bytes of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += bytes.byteLength
    if (size > 7000000) throw Error('Document too large')
    chunks.push(bytes)
  }
  const body = Buffer.concat(chunks)
  const digest = createHash('sha256').update(body).digest('hex')
  let doc = ''
  if (id === 'bj') {
    const { PDFParse } = await import('pdf-parse')
    const pdf = new PDFParse({ data: new Uint8Array(body) })
    try {
      doc = (await pdf.getText({ partial: [104, 106] })).text
    } finally {
      await pdf.destroy()
    }
  } else doc = new TextDecoder(id === 'yy' ? 'gb18030' : 'utf8').decode(body)
  const items = readTariffs(id, doc)
  if (!items.length) return null
  return {
    id,
    url: s.url,
    issuer: s.name,
    scope: s.scope,
    date: s.date,
    checkedAt: new Date().toISOString(),
    digest,
    items,
  }
}
function cached(id: SourceId, refresh = false) {
  const hit = cache.get(id)
  if (!refresh && hit && hit.until > Date.now()) return hit.value
  const entry = {
    until: Date.now() + 6 * 3600000,
    value: download(id).catch(() => null),
  }
  if (!hit || hit.until <= Date.now()) cache.set(id, entry)
  entry.value.then((x) => {
    if (!x) entry.until = Date.now() + 60000
    if (cache.get(id) === entry || cache.get(id) === hit) cache.set(id, entry)
  })
  return entry.value
}
export function selectSources(disease: string, japan: boolean): SourceId[] {
  if (
    !/鼻咽癌|肺癌|肝癌|乳腺癌|nasopharyngeal|breast_cancer|lung_cancer|liver_cancer/i.test(
      disease,
    )
  )
    return []
  return sourceIds.filter((id) => japan || !['qst', 'osaka'].includes(id))
}
export async function retrieve(
  ids: SourceId[],
  loader: (id: SourceId) => Promise<RecordRow | null> = cached,
): Promise<Evidence> {
  const result: Evidence = {
    status: 'no_match',
    records: [],
    missing: [],
    flags: [],
  }
  if (!ids.length) return result
  if (process.env.REPORT_PRICE_LOOKUP === 'false')
    return { ...result, status: 'disabled' }
  const rows = await Promise.all(
    ids.map(async (id) => {
      const s = sources[id]
      const today = new Date().toISOString().slice(0, 10)
      if (
        s.date > today ||
        (['cd', 'yy'].includes(id) && today >= '2030-08-01')
      )
        return null
      try {
        return await loader(id)
      } catch {
        return null
      }
    }),
  )
  rows.forEach((row, i) => {
    if (row) result.records.push(row)
    if (!row || row.items.length < (['qst', 'osaka'].includes(ids[i]) ? 1 : 2))
      result.missing.push(ids[i])
  })
  result.status = !result.records.length
    ? 'unavailable'
    : result.missing.length
      ? 'partial'
      : 'matched'
  return result
}

export function startPriceRefresh() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return () => {}
  let busy = false
  const refresh = async () => {
    if (busy) return
    busy = true
    try {
      const result = await retrieve(sourceIds, (id) => cached(id, true))
      if (result.missing.length)
        console.warn('Price refresh incomplete', result.missing)
    } finally {
      busy = false
    }
  }
  void refresh()
  const timer = setInterval(() => void refresh(), 5 * 60 * 60 * 1000)
  timer.unref()
  return () => clearInterval(timer)
}
