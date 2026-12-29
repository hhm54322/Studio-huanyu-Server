import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { PublicSourceError } from './publicDocument.js'

type Checked = { checkedAt: string; digest: string }
type State<T> = {
  status: 'ok' | 'changed' | 'failed' | 'recovered'
  attemptedAt: string
  failures: number
  reason?: string
  lastGood?: T
  previous?: T
  lastFailureAt?: string
  lastChangeAt?: string
}
const hour = 3600000
export const refreshInterval = 5 * hour
export const dataDir = () =>
  process.env.REPORT_SOURCE_DIR || join(homedir(), '.huanyu', 'report-sources')
export class SourceStore<T extends Checked> {
  private running = new Map<string, Promise<T | null>>()
  private cache = new Map<string, { until: number; value: T | null }>()
  constructor(
    private dir: () => string = dataDir,
    private now = Date.now,
    // Only for issuers with a machine-checked ISO issue date or month.
    private published?: (row: T) => string | undefined,
  ) {}
  // Read a background result that finished after a preview timed out.
  // Never start or extend a request, read a disk snapshot or serve an expired entry.
  current(id: string): T | null {
    const hit = this.cache.get(id)
    return hit && hit.until > this.now() ? hit.value : null
  }
  // Only current, validated responses go into reports. Disk snapshots are audit-only.
  get(id: string, read: () => Promise<T | null>, force = false, compare?: (value: T) => string, budgetMs = 9000) {
    const hit = this.cache.get(id)
    if (!force && hit && hit.until > this.now()) return Promise.resolve(hit.value)
    const pending = this.running.get(id)
    if (pending) return force ? pending : this.withinBudget(pending, budgetMs)
    const task = this.fetch(id, read, compare).finally(() => this.running.delete(id))
    this.running.set(id, task)
    return force ? task : this.withinBudget(task, budgetMs)
  }
  // A slow public server may finish in the background. Do not delay the medical
  // report for both network retries. Only a verified result populates the cache.
  private async withinBudget(task: Promise<T | null>, budgetMs: number) {
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        task,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), budgetMs)
          timer.unref()
        }),
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
  private async fetch(id: string, read: () => Promise<T | null>, compare?: (value: T) => string) {
    const file = join(this.dir(), id + '.json')
    let prev: State<T> | undefined
    try {
      prev = JSON.parse(await readFile(file, 'utf8'))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('Source audit unreadable', id)
    }
    let value: T | null = null
    let reason = 'structure'
    let changed = false
    const signature = compare ?? ((v: T) => v.digest)
    for (let i = 0; i < 3; i++) {
      try {
        value = await read()
        if (!value) {
          reason = 'structure'
          break
        }
        const lastPeriod = prev?.lastGood && this.published?.(prev.lastGood)
        const period = this.published?.(value)
        if (lastPeriod && (!period || period < lastPeriod)) {
          reason = 'older_publication'
          value = null
          break
        }
        const revised = prev?.lastGood && signature(prev.lastGood) !== signature(value)
        if ((compare && revised) || (period && (period !== lastPeriod || revised || prev?.status === 'failed'))) {
          const confirmation = await read()
          if (!confirmation || signature(confirmation) !== signature(value) ||
              this.published?.(confirmation) !== period) {
            reason = 'inconsistent_change'
            value = null
            break
          }
          value = confirmation
        }
        changed = !!prev?.lastGood && signature(prev.lastGood) !== signature(value)
        break
      } catch (error) {
        value = null
        const code = String((error as NodeJS.ErrnoException)?.code ?? '')
        reason =
          error instanceof PublicSourceError
            ? error.reason
            : [
                  'ECONNRESET',
                  'ETIMEDOUT',
                  'ENOTFOUND',
                  'ABORT_ERR',
                  'EAI_AGAIN',
                  'ERR_TLS_CERT_ALTNAME_INVALID',
                ].includes(code)
              ? code
              : code === '28'
                ? 'timeout'
                : 'transport_or_decode'
        if (/^(http_4\d\d|challenge|size_limit|ERR_TLS_CERT_ALTNAME_INVALID)$/.test(reason)) break
        if (
          i === 1 &&
          ![
            'ETIMEDOUT',
            'ECONNRESET',
            'EAI_AGAIN',
            'timeout',
            'http_502',
            'http_503',
            'http_504',
          ].includes(reason)
        )
          break
        if (i < 2) await new Promise((resolve) => setTimeout(resolve, i === 0 ? 350 : 2000))
      }
    }
    const state: State<T> = {
      attemptedAt: new Date(this.now()).toISOString(),
      status: !value
        ? 'failed'
        : changed
          ? 'changed'
          : prev?.status === 'failed'
            ? 'recovered'
            : 'ok',
      failures: value ? 0 : (prev?.failures ?? 0) + 1,
      lastGood: value ?? prev?.lastGood,
      previous: changed ? prev?.lastGood : prev?.previous,
      reason: value ? undefined : reason,
      lastFailureAt: value ? prev?.lastFailureAt : new Date(this.now()).toISOString(),
      lastChangeAt: changed ? new Date(this.now()).toISOString() : prev?.lastChangeAt,
    }
    this.cache.set(id, { until: this.now() + (value ? 6 * hour : 60000), value })
    if (state.status !== 'ok')
      console.warn('Report source', id, state.status, reason && !value ? reason : '')
    try {
      await mkdir(this.dir(), { recursive: true, mode: 0o700 })
      const tmp = file + '.' + process.pid + '.tmp'
      await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 })
      await rename(tmp, file)
    } catch {
      console.error('Cannot persist source audit', id)
    }
    return value
  }
}

export function intervalVerified(run: {
  trigger?: string
  previousStartedAt?: string
  startedAt: string
  finishedAt: string
  processStartedAt: string
  intervalMs: number
}) {
  const start = Date.parse(run.startedAt)
  const prior = Date.parse(run.previousStartedAt ?? '')
  const elapsed = start - prior
  return (
    run.trigger === 'interval' &&
    run.intervalMs === refreshInterval &&
    Date.parse(run.processStartedAt) <= prior &&
    start <= Date.parse(run.finishedAt) &&
    elapsed >= refreshInterval - 1000 &&
    elapsed <= refreshInterval + 60000
  )
}

export function schedule(job: () => Promise<void>, interval = refreshInterval) {
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      await job()
    } catch {
      console.error('Report source refresh failed')
    } finally {
      busy = false
    }
  }
  void run()
  const timer = setInterval(() => void run(), interval)
  timer.unref()
  return () => clearInterval(timer)
}
