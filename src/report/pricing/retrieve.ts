import {collectResearch,researchIds} from './planningSources.js'
import { pendingSources, collected } from './feeQueue.js'
import { refreshClinicGuides } from './clinicPublication.js'
import { refreshServiceGuides } from './servicePublication.js'
import { refreshEpisodeSources } from './episodeSources.js'
import { refreshOrders } from './orderCatalog.js'
import { refreshPharmacy } from './pharmacy.js'
import { bAll } from "./benchmarks.js"
import {refreshDiscovery} from './discovery.js'
import { eligible, serviceGroups, type Group } from './departmentFees.js'
import { approvedUrl, resolvePackage, validPackageTerm } from './directory.js'
import { SourceStore, schedule, scheduleRecovery, dataDir, refreshInterval } from './refresh.js'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { refreshReferences, monitorIds, qdDocument } from './references.js'
import { annualExpiry, visible, hip, knee, spine, cart, dental, radiation } from './projects.js'
import { refreshVolumes, centreIds } from './centres.js'
import { publicDocument } from './publicDocument.js'
import { refreshExchange } from './exchange.js'
import { evidence, sources, sourceIds, readTariffs, type SourceId, type Evidence } from './catalog.js'
type RecordRow = Evidence['records'][number]
const store = new SourceStore<RecordRow>(undefined, undefined, undefined, (id, row) => {
  if (row.id !== id || !sourceIds.includes(row.id) || !evidence.shape.records.element.safeParse(row).success) return false
  const source = sources[row.id]
  return approvedUrl(row.id, row.url) && row.date === source.date && row.scope === source.scope &&
    row.issuer === source.name && valid(row.id, undefined, row.validThrough) &&
    complete(row.id, row) && plausible(row)
})
// Reopening a report never reuses stale tariffs from its JSON snapshot.
export function currentTariff(id:SourceId){
  if(process.env.REPORT_PRICE_LOOKUP==='false'||!sourceIds.includes(id))return
  return store.local(id)??undefined
}
const localDate = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
// An expired offer must disappear from reports but the collector must still
// check the official index for renewals.
function canCollect(id: SourceId, today = localDate()) {
  return sources[id].date <= today && !(['cd', 'yy'].includes(id) && today >= '2030-08-01')
}
export function valid(
  id: SourceId,
  today = localDate(),
  validThrough?: string,
) {
  return (
    canCollect(id,today) &&
    (id === 'zjuHip' || id === 'zjuKnee' ? validPackageTerm(validThrough,today) :
      !validThrough || today <= validThrough)
  )
}
export function complete(id: SourceId, row: RecordRow) {
  const s = sources[id]
  const expected =
    'required' in s && s.required.length
      ? s.required
      : ['qst', 'osaka', 'fj'].includes(id)
        ? ['carbon']
        : ['sh', 'sz'].includes(id)
          ? ['archPlacement', 'fixedReconstruction']
          : ['imrt', 'proton']
  return (
    row.id === id &&
    row.items.length === expected.length &&
    expected.every((m) => row.items.some((i) => i.source === id && i.method === m))
  )
}
export async function download(id: SourceId, get=publicDocument): Promise<RecordRow | null> {
  const s = sources[id]
  const pages =
    id === 'bjVisit' ? [142] : id === 'ah'
      ? [1, 3, 32, 35, 38]
      : id === 'smc'
        ? [1, 15]
        : id === 'nice'
          ? [1, 5]
          : id === 'fj'
            ? [1]
            : id === 'bj'
              ? [104, 106]
              : id === 'sh'
                ? [5, 6]
                : undefined
  const packageId = id === 'zjuHip' || id === 'zjuKnee' ? id : null
  const listing = packageId ? await resolvePackage(packageId) : null
  if (packageId && !listing) return null
  const { doc, digest, checkedAt } =
    listing ??
    (id === 'qd'
      ? await qdDocument(6663)
      : await get(s.url, pages, id === 'yy' ? 'gb18030' : 'utf8'))
  const items = readTariffs(id, doc)
  if (!items.length) return null
  const validThrough = ['zjuHip', 'zjuKnee'].includes(id) ? annualExpiry(visible(doc)) : undefined
  if (!valid(id, undefined, validThrough)) return null
  if (
    listing &&
    (listing.expiry !== validThrough ||
      listing.amounts.some((value, i) => items[i]?.amount !== value))
  )
    return null
  return {
    id,
    url: listing?.url ?? s.url,
    issuer: s.name,
    scope: s.scope,
    date: s.date,
    validThrough,
    checkedAt,
    digest,
    items,
  }
}
const tariffFacts=(r:RecordRow)=>JSON.stringify([r.url, r.validThrough, r.items])
export async function importShenzhenFees(pages:[typeof publicDocument,typeof publicDocument]){
  const [a,b]=await Promise.all(pages.map(get=>download('sz',get)))
  return a && b ? store.importPair('sz',a,b,tariffFacts) : null
}
function refreshTariff(id: SourceId) {
  return store.refresh(
    id,
    async () => canCollect(id) ? download(id) : null,
    tariffFacts,
  )
}
// Independent bounds relative to reviewed observations, never a substitute for extracted prices.
const anchors: Partial<Record<SourceId, number[]>> = {
  hje: [15700],
  whAxi: [1200000],
  shRelma: [1290000],
  smc: [280451],
  nice: [280451],
  victoria: [7343],
  toothi: [10995],
  zjuHip: [39000, 64000],
  zjuKnee: [36000, 61000],
  nk: [3500, 4200, 3900],
  qd: [1200000, 1290000],
  fj: [49500, 16500, 198000],
  summit: [21025, 19205, 57780],
  oss: [12800, 39000],
  ramsay: [17280, 17082],
  spire: [16667],
  sgHip: [47875],
  sgKnee: [43138],
  sgFusion: [78467],
}
export function plausible(row: RecordRow) {
  const base = anchors[row.id]
  if (!base) return true
  const values = row.items.flatMap((i) =>
    [i.amount, i.next, i.cap].filter((n): n is number => n !== undefined),
  )
  return (
    values.length === base.length &&
    values.every(
      (v, i) =>
        Math.abs(v / base[i] - 1) <=
        (['whAxi', 'shRelma', 'smc', 'qd', 'nk', 'fj', 'nice'].includes(row.id) ? 0 : 0.15),
    )
  )
}
export function selectSources(text: string, japan: boolean, regions: string[] = []): SourceId[] {
  const joint = hip.test(text) || knee.test(text)
  const back = spine.test(text)
  const beam = radiation.test(text)
  return sourceIds.filter((id) => {
    const s = sources[id]
    if ('region' in s && s.region && !regions.includes(s.region)) return false
    if (Object.hasOwn(serviceGroups, id))
      return serviceGroups[id as Group].some((method) => eligible(method, text))
    switch (id) {
      case 'toothi':
      case 'sh':
      case 'sz':
      case 'hb':
        return dental.test(text)
      case 'qst':
      case 'osaka':
        return japan && beam
      case 'zjuHip':
      case 'sgHip':
        return hip.test(text)
      case 'zjuKnee':
      case 'sgKnee':
      case 'hje':
        return knee.test(text)
      case 'nk':
        return joint || back
      case 'victoria':
      case 'oss':
      case 'sgFusion':
        return back
      case 'summit':
        return joint || back
      case 'ramsay':
        return joint
      case 'whAxi':
      case 'shRelma':
        // Retained only for auditing older invoices. Pre-adjustment list
        // prices are never candidate evidence for a current self-pay visit.
        return false
      case 'smc':
        return cart.test(text) && !bAll.test(text)
      default:
        return beam
    }
  })
}
export async function retrieve(
  ids: SourceId[],
  loader: (id: SourceId) => Promise<RecordRow | null> = (id) => store.get(id),
): Promise<Evidence> {
  const result: Evidence = {
    status: 'no_match',
    records: [],
    missing: [],
    flags: [],
  }
  if (!ids.length) return result
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return { ...result, status: 'disabled' }
  const rows = await Promise.all(
    ids.map(async (id) => {
      if (!canCollect(id)) return null
      try {
        const row = await loader(id)
        return valid(id, undefined, row?.validThrough) ? row : null
      } catch {
        return null
      }
    }),
  )
  rows.forEach((row, i) => {
    if (row) result.records.push(row)
    if (!row || !complete(ids[i], row)) result.missing.push(ids[i])
  })
  result.status = !result.records.length
    ? 'unavailable'
    : result.missing.length
      ? 'partial'
      : 'matched'
  return result
}

export async function refreshAll() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false')
    return { fees: await retrieve(sourceIds), counts: [], refs: { references: [], flags: [] }, exchange:null }
  // Expiry must be recorded even if no report requests this source.
  await Promise.all(sourceIds.filter((id) => !canCollect(id)).map(refreshTariff))
  const [fees, counts, refs, exchange] = await Promise.all([
    retrieve(sourceIds, refreshTariff),
    refreshVolumes(),
    refreshReferences(),
    refreshExchange().catch(()=>null),
  ])
  if (counts.length !== centreIds.length || fees.missing.length || refs.flags.length)
    console.warn(
      'Report refresh incomplete',
      fees.missing,
      refs.flags,
      centreIds.filter((id) => !counts.some((c) => c.id === id)),
    )
  return { fees, counts, refs, exchange }
}
export function startPriceRefresh() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return () => {}
  let stopped = false
  // Poll only marked catalogue entries between regular collections. Never
  // fetch a URL supplied by the model. A marker is consumed on success.
  let refreshing=false
  const stopGaps=schedule(async()=>{
    if(refreshing || stopped)return
    const pending=await pendingSources([...sourceIds,...monitorIds,...researchIds])
    if(!pending.length||refreshing||stopped)return
    const [fees,refs,published]=await Promise.all([
      retrieve(sourceIds.filter(id=>pending.includes(id)&&canCollect(id)),refreshTariff),
      refreshReferences(pending),collectResearch(pending),
    ])
    await Promise.all([...fees.records,...refs.references].map(r=>collected(r.id)).concat(published.map(collected)))
  },5*60000)
  let cancelRecovery: (() => void) | undefined
  const processStartedAt = new Date().toISOString()
  let lastStartedAt: string | undefined
  const stop = schedule(async () => {
    cancelRecovery?.()
    const startedAt = new Date().toISOString()
    const previousStartedAt = lastStartedAt
    lastStartedAt = startedAt
    refreshing=true
    void collectResearch().then(ids=>Promise.all(ids.map(collected))).catch(()=>console.warn('Fee evidence collection failed'))
    void refreshClinicGuides().catch(()=>console.warn('Clinic guide refresh unavailable'))
    void refreshServiceGuides().catch(()=>console.warn('Self-pay guide refresh unavailable'))
    void refreshDiscovery().catch(()=>console.warn('Literature discovery unavailable'))
    const [{ fees, counts, refs, exchange }, episodeMissing, pharmacyMissing, orderMissing] = await Promise.all([
      refreshAll(),refreshEpisodeSources().catch(()=>['episode-sources']),
      refreshPharmacy().catch(()=>['pharmacy-sources']),
      refreshOrders().catch(()=>['order-sources']),
    ]).finally(()=>{refreshing=false})
    const queued=await pendingSources([...sourceIds,...monitorIds,...researchIds])
    await Promise.all([...fees.records,...refs.references].filter(r=>queued.includes(r.id)).map(r=>collected(r.id)))
    const missing = [
      ...episodeMissing,
      ...pharmacyMissing,
      ...orderMissing,
      ...(!exchange ? ['ecb-daily'] : []),
      ...fees.missing,
      ...refs.flags,
      ...centreIds.filter((id) => !counts.some((c) => c.id === id)),
    ]
    const run = {
      trigger: previousStartedAt ? 'interval' : 'startup',
      processStartedAt,
      pid: process.pid,
      previousStartedAt,
      startedAt,
      finishedAt: new Date().toISOString(),
      intervalMs: refreshInterval,
      prices: fees.records.length,
      volumes: counts.length,
      references: refs.references.length,
      exchange:exchange?.day,
      missing,
    }
    try {
      await mkdir(dataDir(), { recursive: true, mode: 0o700 })
      const file = join(dataDir(), 'scheduler.json')
      const tmp = file + '.' + process.pid + '.tmp'
      await writeFile(tmp, JSON.stringify(run), { mode: 0o600 })
      await rename(tmp, file)
      console.info(
        'Report scheduler completed',
        run.prices,
        run.volumes,
        run.references,
        'missing',
        missing.length,
      )
    } catch {
      console.error('Report scheduler audit failed')
    }
    if (stopped || !missing.length) return
    cancelRecovery = scheduleRecovery(
      missing.map(id => id.replace(/^missing_reference:/, '')),
      async ids => {
        await Promise.all([
          retrieve(fees.missing.filter(id => ids.includes(id) && canCollect(id)), refreshTariff),
          refreshVolumes(centreIds.filter(id => ids.includes(id))),
          refreshReferences(ids),
          refreshEpisodeSources(undefined,ids),
          refreshPharmacy(undefined,ids),
          refreshOrders(undefined,ids),
          ids.includes('ecb-daily') ? refreshExchange() : null,
        ])
      },
    )
  })
  return () => {
    stopped = true
    stopGaps()
    stop()
    cancelRecovery?.()
  }
}
