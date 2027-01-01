import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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
  publication?: string
  lastGood?: T
  previous?: T
  lastFailureAt?: string
  lastChangeAt?: string
  regionalCheck?: { first: string; second: string; checkedAt: string }
}
const hour = 3600000
export const refreshInterval = 5 * hour
export const dataDir = () =>
  process.env.REPORT_SOURCE_DIR || join(homedir(), '.huanyu', 'report-sources')
// Keep the evidence and its publication decision in one atomic file. A raw
// audit, an older schema or a file copied under a different ID is never a
// report input. checkedAt belongs to the source read, not the last retry.
const snapshot = (id: string, value: Checked) =>
  createHash('sha256').update(JSON.stringify(['report-source-v1', id, value])).digest('hex')
const validId = (id: string) => /^[a-zA-Z0-9_-]+$/.test(id)
const interrupted = (reason?: string) =>
  /^(ETIMEDOUT|ECONNRESET|ECONNREFUSED|truncated|ENOTFOUND|EAI_AGAIN|ABORT_ERR|timeout|empty_schedule|older_publication|challenge|size_limit|ERR_TLS_CERT_ALTNAME_INVALID|transport_or_decode|http_(401|403|408|429|5\d\d))$/.test(reason ?? '')

export class SourceStore<T extends Checked> {
  private running = new Map<string, Promise<T | null>>()
  constructor(
    private dir: () => string = dataDir,
    private now = Date.now,
    // Only for issuers with a machine-checked ISO issue date or month.
    private published?: (row: T) => string | undefined,
    private accepts: (id: string, row: T) => boolean = () => true,
    // An audited observation shipped with the catalogue is eligible only
    // before first collection. On a first-run outage keep its actual date.
    private initial?: (id:string) => T | undefined,
  ) {}

  private eligible(id: string, row: T) {
    try {
      return Date.parse(row.checkedAt) <= this.now() && /^[a-f0-9]{64}$/i.test(row.digest) &&
        this.accepts(id, row)
    } catch {
      return false
    }
  }
  private publishedValue(id: string, state?: State<T>): T | null {
    if (!state?.lastGood || !state.publication ||
        !(state.status === 'failed' ? interrupted(state.reason) :
          ['ok', 'changed', 'recovered'].includes(state.status))) return null
    const row = state.lastGood
    return this.eligible(id, row) && state.publication === snapshot(id, row) ? row : null
  }

  // The synchronous saved-report projection reads exactly the same checked
  // publication as generation. A shipped observation is only an initial
  // seed. Never resurrect it after a withdrawal or an incompatible revision.
  local(id:string, seed?:T):T|null {
    if(!validId(id))return null
    try {
      return this.publishedValue(id,JSON.parse(readFileSync(join(this.dir(),id+'.json'),'utf8')))
    } catch(e) {
      if ((e as NodeJS.ErrnoException).code!=='ENOENT') return null
      const initial=seed??this.initial?.(id)
      return initial&&this.eligible(id,initial) ? structuredClone(initial) : null
    }
  }

  // No network callback, joining a refresh or sharing process state.
  async get(id: string): Promise<T | null> {
    if (!validId(id)) return null
    try {
      return this.publishedValue(id, JSON.parse(await readFile(join(this.dir(), id + '.json'), 'utf8')))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn('Report source unreadable', id)
        return null
      }
      const initial=this.initial?.(id)
      return initial&&this.eligible(id,initial) ? structuredClone(initial) : null
    }
  }

  // Only the scheduled collector and explicit maintenance commands publish.
  refresh(id: string, read: () => Promise<T | null>, compare?: (value: T) => string) {
    if (!validId(id)) throw Error('Invalid catalogue ID')
    const pending = this.running.get(id)
    if (pending) return pending
    const task = this.fetch(id, read, compare).finally(() => this.running.delete(id))
    this.running.set(id, task)
    return task
  }
  // A second trusted collection host can read the very same public URL.
  // Never accept a price supplied by the remote caller. The receiver parses
  // both documents afresh with the local catalogue before it calls this method.
  async importPair(id:string,a:T,b:T,compare:(v:T)=>string) {
    if(!validId(id)||this.running.has(id)||!this.eligible(id,a)||!this.eligible(id,b)||
       Date.parse(a.checkedAt)>=Date.parse(b.checkedAt)||compare(a)!==compare(b))return null
    const check={first:a.digest,second:b.digest,checkedAt:b.checkedAt}
    const task=this.fetch(id,async()=>b,compare,check).finally(()=>this.running.delete(id))
    this.running.set(id,task)
    return task
  }
  private async fetch(id: string, read: () => Promise<T | null>, compare?: (value: T) => string,
      regionalCheck?:State<T>['regionalCheck']) {
    const file = join(this.dir(), id + '.json')
    let prev: State<T> | undefined
    try {
      prev = JSON.parse(await readFile(file, 'utf8'))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('Source audit unreadable', id)
      else {
        const initial=this.initial?.(id)
        if(initial && this.eligible(id,initial))
          prev={status:'ok',attemptedAt:initial.checkedAt,failures:0,lastGood:initial,publication:snapshot(id,initial)}
      }
    }
    // An older capture must not undo a newer failure, withdrawal or edit.
    if(regionalCheck && prev && [prev.attemptedAt,prev.lastGood?.checkedAt]
      .some(date=>date && Date.parse(date)>=Date.parse(regionalCheck.checkedAt)))return null
    let value: T | null = null
    let reason = 'structure'
    let changed = false
    let sawRevision = false
    const signature = compare ?? ((v: T) => v.digest)
    for (let i = 0; i < 3; i++) {
      try {
        value = await read()
        if (!value || !this.eligible(id, value)) {
          value = null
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
        if (!regionalCheck && ((compare && revised) || (period && (period !== lastPeriod || revised || prev?.status === 'failed')))) {
          sawRevision = true
          const confirmation = await read()
          if (!confirmation || !this.eligible(id, confirmation) || signature(confirmation) !== signature(value) ||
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
                  'ECONNREFUSED',
                  'ETIMEDOUT',
                  'ENOTFOUND',
                  'ABORT_ERR',
                  'EAI_AGAIN',
                  'ERR_TLS_CERT_ALTNAME_INVALID',
                ].includes(code)
              ? code
              : 'transport_or_decode'
        if (/^(http_4\d\d|empty_schedule|challenge|size_limit|ERR_TLS_CERT_ALTNAME_INVALID)$/.test(reason)) break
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
    // Polling and serving are independent. A failed request leaves the
    // verified publication and its original check time intact. Never revive
    // a withdrawn entry or substitute an unconfirmed revision.
    if(regionalCheck&&!value)return null
    const published = value ?? (!sawRevision && interrupted(reason) ? this.publishedValue(id, prev) : null)
    const state: State<T> = {
      regionalCheck: regionalCheck ?? (!value ? prev?.regionalCheck : undefined),
      publication: published ? snapshot(id, published) : undefined,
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
    if (state.status !== 'ok')
      console.warn('Report source', id, state.status, reason && !value ? reason : '')
    try {
      await mkdir(this.dir(), { recursive: true, mode: 0o700 })
      const tmp = file + '.' + process.pid + '.tmp'
      await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 })
      await rename(tmp, file)
    } catch {
      console.error('Cannot persist report source', id)
      return null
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

async function needsRecovery(id: string) {
  if (!validId(id)) return false
  try {
    const state = JSON.parse(await readFile(join(dataDir(), id + '.json'), 'utf8'))
    return state?.status === 'failed' && interrupted(state.reason)
  } catch {
    return false
  }
}

// Recheck only interrupted publishers between full collections. Re-read their
// audit before each attempt so a recovery, withdrawal or conflict ends retries.
export function scheduleRecovery(
  ids: string[],
  collect: (pending: string[]) => Promise<void>,
  pending = needsRecovery,
) {
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  const delays = [5, 30, 75, 120]
  function next(remaining: string[]) {
    const minutes = delays.shift()
    if (stopped || !minutes || !remaining.length) return
    timer = setTimeout(async () => {
      if (stopped) return
      let retry = remaining
      try {
        const flags = await Promise.all(remaining.map(pending))
        retry = remaining.filter((_, i) => flags[i])
        if (!stopped && retry.length) await collect(retry)
      } catch {
        console.warn('Report source retry failed')
      }
      next(retry)
    }, minutes * 60000)
    timer.unref()
  }
  next([...new Set(ids)])
  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
  }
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
