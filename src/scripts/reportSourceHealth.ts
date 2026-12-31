// Check the scheduler itself. Do not contact sources or refresh stale timestamps.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDir, refreshInterval, intervalVerified, SourceStore } from '../report/pricing/refresh.js'
import { approvedUrl } from '../report/pricing/directory.js'
import { sourceIds } from '../report/pricing/catalog.js'
import { valid, complete, plausible } from '../report/pricing/retrieve.js'
import { centreIds, volumes } from '../report/pricing/centres.js'
import { monitorIds, approvedReference } from '../report/pricing/references.js'

const ids = [...sourceIds, ...centreIds, ...monitorIds]
const problems: string[] = []
const audited = new Map<string, number>()
const urls = new Set<string>()
const published = new SourceStore()
for (const id of ids) {
  try {
    const state = JSON.parse(await readFile(join(dataDir(), id + '.json'), 'utf8'))
    const result = state.lastGood
    if (
      !result ||
      result.id !== id ||
      !/^[a-f0-9]{64}$/.test(result.digest) ||
      !['changed', 'ok', 'recovered', 'failed'].includes(state.status)
    ) {
      problems.push(id + ' invalid record or no successful audit: ' + (state.reason ?? 'structure'))
      continue
    }
    const time = Date.parse(result.checkedAt)
    audited.set(id, time)
    urls.add(result.url)
    const age = Date.now() - time
    const profile = monitorIds.find((key) => key === id)
    const centre = centreIds.find((key) => key === id)
    if (
      (profile &&
        (!approvedReference(profile, result.url) || !result.summary || !result.summaryEn)) ||
      (centre && (result.url !== volumes[centre].url || !(result.count > 0)))
    ) {
      problems.push(id + ' invalid reference')
      continue
    }
    const source = sourceIds.find((key) => key === id)
    if (
      state.lastGood &&
      source &&
      (!valid(source, undefined, state.lastGood?.validThrough) ||
        !approvedUrl(source, state.lastGood?.url) ||
        !complete(source, state.lastGood) ||
        !plausible(state.lastGood))
    )
      problems.push(id + ' expired or changed catalogue')
    else if (
      state.status === 'failed' ||
      !Number.isFinite(age) ||
      age < 0 ||
      age >= refreshInterval + 3600000 ||
      !(await published.get(id))
    )
      problems.push(
        id +
          ' ' +
          (state.reason ?? 'stale') +
          ' last success ' +
          (state.lastGood?.checkedAt ?? 'never'),
      )
  } catch {
    problems.push(id + ' missing audit')
  }
}
console.log(
  'Report sources',
  ids.length - problems.length,
  '/',
  ids.length,
  dataDir(),
  'distinct cited URLs',
  urls.size,
)
const requireInterval = process.argv.includes('--require-interval')
if (process.argv.includes('--scheduled') || requireInterval) {
  try {
    const run = JSON.parse(await readFile(join(dataDir(), 'scheduler.json'), 'utf8'))
    const age = Date.now() - Date.parse(run.finishedAt)
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > refreshInterval + 3600000 ||
      run.intervalMs !== refreshInterval ||
      run.prices + run.volumes + run.references + run.missing.filter((id: string) => id !== 'ecb-daily').length !== ids.length
    )
      throw Error()
    for (const [id, time] of audited) {
      if (time < Date.parse(run.startedAt))
        problems.push(id + ' has not refreshed in the latest cycle')
    }
    if (requireInterval && !intervalVerified(run))
      problems.push('No verified five-hour interval since startup')
    console.log(
      'Last automatic cycle',
      run.trigger,
      run.pid,
      run.previousStartedAt,
      run.startedAt,
      run.finishedAt,
      'initial misses',
      run.missing.length,
      'interval',
      run.intervalMs,
    )
  } catch {
    problems.push('No recent automatic cycle for this catalog')
  }
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
