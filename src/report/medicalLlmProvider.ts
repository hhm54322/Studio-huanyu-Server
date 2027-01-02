import { AsyncLocalStorage } from 'node:async_hooks'
import type { ReviewReason } from './reviewProtocol.js'
import { config } from '../config.js'
import { recordMedicalCall, type KnowledgeStats } from './reportKnowledge.js'
import { appendExpertKnowledge } from '../expert/knowledge.js'

export type MedicalLlmMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type RequestOptions = {
  // Only the fee worker supplies this callback. Never include headers or
  // unrestricted response bodies in a report or its generation event.
  feeCapture?:(body:string,status:number,raw:string)=>Promise<void>
  purpose?: 'patient-copy'
  expertKnowledgeModules?: string[]
  messages: MedicalLlmMessage[]
  temperature: number
  timeoutMs?: number
  stream?: boolean
  responseFormat?: 'json_object' | ''
  maxTokens?: number
  maxAttempts?: number
  disableFallbackVariants?: boolean
  requireComplete?: boolean
}

type ProviderSettings = {
  apiKey: string
  baseUrl: string
  model: string
  timeoutMs: number
  stream: boolean
  responseFormat: 'json_object' | ''
  provider: string
}

// Share throttling across sections of concurrent reports in this worker.
const rateLimitedUntil = new Map<string, number>()
// The direct Ling endpoint permits two requests per second across sections.
// Reserve starts, not completions, so independent sections can still run in parallel.
let nextLingStart = 0
async function waitForSlot(url: string) {
  const ling = /^https:\/\/api\.ant-ling\.com(?:\/|$)/i.test(url)
  for (;;) {
    const now = Date.now()
    const remaining = Math.max(ling ? nextLingStart : 0, rateLimitedUntil.get(url) ?? 0) - now
    if (remaining <= 0) {
      if (ling) nextLingStart = now + 550
      return
    }
    await sleep(remaining)
  }
}
export function retryDelay(value: string | null, attempt: number, now = Date.now()) {
  const fromHeader = value && !/^\d+$/.test(value) ? Date.parse(value) - now : Number(value) * 1000
  return Math.min(
    60000,
    Math.max(2500 * 2 ** attempt, Number.isFinite(fromHeader) ? fromHeader : 0),
  )
}
// Retrying with a different output format cannot resolve authorization or billing.
export const isPermanentMedicalLlmError = (err: unknown) =>
  err instanceof Error && /request failed: (?:401|402|403)\b/.test(err.message)

const retryableStatuses = new Set([408, 429, 500, 502, 503, 504])
const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

type ReportedUsage = {
  prompt_tokens?: unknown
  completion_tokens?: unknown
  prompt_tokens_details?: { cached_tokens?: unknown }
}

type UsageCounts = {
  reportedResponses: number
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
}

const emptyCounts = (): UsageCounts => ({
  reportedResponses: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
})

function tokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

// One cumulative usage per HTTP response. Count even a billable output that
// fails validation. A missing usage record is not a zero-cost response.
const recordUsage = (request: MedicalLlmRequestUsage | null, usage?: ReportedUsage) => {
  if (
    !request ||
    !usage ||
    !tokenCount(usage.prompt_tokens) ||
    !tokenCount(usage.completion_tokens)
  )
    return
  const cached = usage.prompt_tokens_details?.cached_tokens
  request.reportedResponses++
  request.inputTokens += usage.prompt_tokens
  request.outputTokens += usage.completion_tokens
  if (tokenCount(cached) && cached <= usage.prompt_tokens) request.cachedInputTokens += cached
}

export const medicalLlmUsageTotals = (metrics: MedicalLlmUsageMetrics) => {
  const totals = emptyCounts()
  const recheck = metrics.requests.find((row) => row.quotaRecheckId)
  for (const request of metrics.requests) {
    totals.reportedResponses += request.reportedResponses
    totals.inputTokens += request.inputTokens
    totals.cachedInputTokens += request.cachedInputTokens
    totals.outputTokens += request.outputTokens
  }
  return {
    ...totals,
    ...(metrics.knowledge?{knowledge:metrics.knowledge}:{}),
    ...(metrics.repairs ? {repairs:metrics.repairs} : {}),
    ...(metrics.reviewRecovery ? {reviewRecovery:metrics.reviewRecovery} : {}),
    ...(metrics.guideRepairFields ? {guideRepairFields:metrics.guideRepairFields} : {}),
    ...(metrics.sectionRepairFields ? {sectionRepairFields:metrics.sectionRepairFields} : {}),
    logicalRequests: metrics.logicalRequests,
    httpRequests: metrics.httpRequests,
    missingUsage: metrics.httpRequests - totals.reportedResponses,
    ...(recheck ? {
      quotaRecheck: {
        providerRequestId: recheck.quotaRecheckId,
        model: recheck.model,
        recovered: recheck.success,
      },
    } : {}),
    inFlight:
      metrics.logicalRequests - metrics.successfulLogicalRequests - metrics.failedLogicalRequests,
  }
}

export type MedicalLlmRequestUsage = UsageCounts & {
  id: number
  provider: string
  model: string
  startedAt: string
  durationMs?: number
  variantsTried: number
  httpAttempts: number
  quotaRecheckId?: string
  success: boolean
  error?: string
}

export type MedicalLlmUsageMetrics = {
  repairs?: Record<string, number>
  reviewRecovery?: {reason:ReviewReason|'invalid-id'|'provider';lines:number;groupsDone:number}[]
  guideRepairFields?: string[][]
  sectionRepairFields?: {section:string;fields:string[]}[]
  knowledge?:KnowledgeStats
  logicalRequests: number
  successfulLogicalRequests: number
  failedLogicalRequests: number
  httpRequests: number
  requests: MedicalLlmRequestUsage[]
}

// Only aggregate numeric counters and configured model IDs, never prompts or replies.
export function medicalLlmUsageByModel(metrics: MedicalLlmUsageMetrics) {
  const byModel = new Map<string, UsageCounts & { httpRequests: number }>()
  for (const request of metrics.requests) {
    const row = byModel.get(request.model) ?? { ...emptyCounts(), httpRequests: 0 }
    row.httpRequests += request.httpAttempts
    row.reportedResponses += request.reportedResponses
    row.inputTokens += request.inputTokens
    row.cachedInputTokens += request.cachedInputTokens
    row.outputTokens += request.outputTokens
    byModel.set(request.model, row)
  }
  return Object.fromEntries(byModel)
}

let medicalLlmRequestSeq = 0
const reportFailures = new WeakMap<MedicalLlmUsageMetrics, Error>()
// A direct Ling 402 sometimes clears within seconds. Only a confirmed,
// unmetered rejection can be re-submitted. Never replay a completed section.
const quotaRechecks = new WeakMap<MedicalLlmUsageMetrics, Promise<void>>()
function quotaRejection(settings: ProviderSettings, body: string) {
  if (settings.provider !== 'ant_ling' || settings.baseUrl !== 'https://api.ant-ling.com/v1')
    return
  try {
    const data = JSON.parse(body)
    if (data?.error?.code === 402 && data.error.type === 'balance_insufficient' &&
        !data.usage && !data.choices && typeof data.id === 'string' &&
        /^[a-z0-9_-]{8,80}$/i.test(data.id)) return data.id as string
  } catch {
    // Unknown gateway responses are terminal.
  }
}
const medicalLlmUsageStorage = new AsyncLocalStorage<MedicalLlmUsageMetrics>()

export const createMedicalLlmUsageMetrics = (): MedicalLlmUsageMetrics => ({
  logicalRequests: 0,
  successfulLogicalRequests: 0,
  failedLogicalRequests: 0,
  httpRequests: 0,
  requests: [],
})

export function recordRepair(section:'budget'|'hospitals'|'pathway'|'review'|'guide'|'localization',fields?:readonly string[]) {
  const metrics=medicalLlmUsageStorage.getStore()
  if(metrics){
    const counts=metrics.repairs??={}
    counts[section]=(counts[section]??0)+1
    // Only caller-owned schema keys. No prompts, drafts or patient identifiers.
    if(section==='guide' && fields?.length)(metrics.guideRepairFields??=[]).push([...fields])
    if(section==='budget'||section==='pathway'||section==='hospitals')
      (metrics.sectionRepairFields??=[]).push({section,fields:fields?[...fields]:[]})
  }
}

// Record only fixed categories and sizes. No patient text, field values
// or provider responses are included in generation events.
export function recordReviewRecovery(reason:ReviewReason|'invalid-id'|'provider',lines:number,groupsDone:number){
  const metrics=medicalLlmUsageStorage.getStore()
  if(metrics)(metrics.reviewRecovery??=[]).push({reason,lines,groupsDone})
}

export function countKnowledge(stats:KnowledgeStats){
  const metrics=medicalLlmUsageStorage.getStore()
  if(metrics)metrics.knowledge=stats
}

export const runWithMedicalLlmUsageMetrics = async <T>(
  metrics: MedicalLlmUsageMetrics,
  task: () => Promise<T>,
) =>
  medicalLlmUsageStorage.run(metrics, async () => {
    try {
      return await task()
    } catch (error) {
      // Promise.all rejects before other sections finish. A late reference
      // lookup must not start a paid review after the report has failed.
      if (!reportFailures.has(metrics))
        reportFailures.set(metrics, new Error('Medical report generation already failed'))
      throw error
    }
  })

export const summarizeMedicalLlmUsageMetrics = (metrics: MedicalLlmUsageMetrics) => ({
  ...medicalLlmUsageTotals(metrics),
  successfulLogicalRequests: metrics.successfulLogicalRequests,
  failedLogicalRequests: metrics.failedLogicalRequests,
  requests: metrics.requests.map((request) => ({
    id: request.id,
    reportedResponses: request.reportedResponses,
    inputTokens: request.inputTokens,
    cachedInputTokens: request.cachedInputTokens,
    outputTokens: request.outputTokens,
    provider: request.provider,
    model: request.model,
    durationMs: request.durationMs,
    variantsTried: request.variantsTried,
    httpAttempts: request.httpAttempts,
    ...(request.quotaRecheckId ? { quotaRecheckId: request.quotaRecheckId } : {}),
    success: request.success,
    error: request.error,
  })),
})

const sanitizeProviderError = (text: string) =>
  text
    .replace(/sk-[A-Za-z0-9_*.-]{8,}/g, 'sk-***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***')

const getProviderSettings = (purpose: RequestOptions['purpose']): ProviderSettings | null => {
  const hasMedicalKey = Boolean(config.medicalLlmApiKey.trim())
  const apiKey = hasMedicalKey ? config.medicalLlmApiKey.trim() : config.openaiApiKey.trim()
  if (!apiKey) return null
  // Resolve per request. A concurrent writer must never change the process-wide
  // model used by clinical sections, reviewers, or another report.
  const useAir =
    hasMedicalKey &&
    purpose === 'patient-copy' &&
    config.medicalLlmProvider === 'ant_ling' &&
    config.medicalLlmModel === 'Ling-3.2-flash' &&
    config.medicalLlmCopyModel === 'Ling-3.2-air'

  return {
    apiKey,
    baseUrl: hasMedicalKey ? config.medicalLlmBaseUrl : config.openaiBaseUrl,
    model: useAir ? config.medicalLlmCopyModel : hasMedicalKey ? config.medicalLlmModel : config.openaiModel,
    timeoutMs: hasMedicalKey ? config.medicalLlmTimeoutMs : config.openaiReportTimeoutMs,
    stream: hasMedicalKey ? config.medicalLlmStream : true,
    responseFormat: hasMedicalKey
      ? config.medicalLlmResponseFormat === 'json_object'
        ? 'json_object'
        : ''
      : 'json_object',
    provider: hasMedicalKey ? config.medicalLlmProvider : 'openai-compatible',
  }
}

const normalizeMessageContent = (content: unknown) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''

  return content
    .map((part) => {
      if (typeof part === 'string') return part
      if (part && typeof part === 'object' && 'text' in part) {
        const text = (part as { text?: unknown }).text
        return typeof text === 'string' ? text : ''
      }
      return ''
    })
    .join('')
}

const readChatCompletionContent = async (
  response: Response,
  requireComplete: boolean | undefined,
  request: MedicalLlmRequestUsage | null,
) => {
  let usage: ReportedUsage | undefined
  let incomplete = false
  const check = (content: string) => {
    // Never repair a provider's interruption sentinel into a patient amount.
    if (
      requireComplete &&
      (incomplete ||
        (/^\s*[{[]/.test(content) &&
          /<\/?arg_value>|\d!\s*[\d,}\]]|[,\[{: ]!\s*["{[]|[a-zA-Z]!\s*[:[]/.test(content)))
    )
      throw new Error('Incomplete medical response')
    return content
  }
  const inspect = (part: {
    usage?: ReportedUsage
    choices?: Array<{ finish_reason?: string }>
  }) => {
    if (part.usage) usage = part.usage
    if (['abort', 'length', 'content_filter'].includes(part.choices?.[0]?.finish_reason ?? ''))
      incomplete = true
  }
  try {
    const contentType = response.headers.get('content-type') || ''

    if (contentType.includes('application/json')) {
      const json = (await response.json()) as {
        usage?: ReportedUsage
        choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>
      }
      inspect(json)
      const content = normalizeMessageContent(json.choices?.[0]?.message?.content)
      if (!content) throw new Error('medical LLM response did not include content')
      return check(content)
    }

    if (!response.body) throw new Error('medical LLM response did not include a readable body')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let rawText = ''
    let sawFrame = false
    let finished = false

    for (;;) {
      const { done, value } = await reader.read()
      const chunkText = decoder.decode(value || new Uint8Array(), { stream: !done })
      rawText += chunkText
      buffer += chunkText
      if (done && buffer) buffer += '\n'
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() || ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line || !line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (!data) continue
        sawFrame = true
        if (data === '[DONE]') {
          finished = true
          continue
        }

        try {
          const chunk = JSON.parse(data) as {
            usage?: ReportedUsage
            choices?: Array<{
              finish_reason?: string
              delta?: { content?: unknown }
              message?: { content?: unknown }
            }>
          }
          inspect(chunk)
          if (chunk.choices?.[0]?.finish_reason === 'stop') finished = true
          content += normalizeMessageContent(
            chunk.choices?.[0]?.delta?.content || chunk.choices?.[0]?.message?.content,
          )
        } catch {
          // Missing a malformed JSON frame could silently drop a digit.
          if (/^[{[]/.test(data)) incomplete = true
        }
      }

      if (done) break
    }

    if (sawFrame && !finished) incomplete = true
    if (!content.trim()) {
      const fallbackText = rawText.trim()
      if (fallbackText) {
        try {
          const json = JSON.parse(fallbackText) as {
            usage?: ReportedUsage
            choices?: Array<{
              finish_reason?: string
              delta?: { content?: unknown }
              message?: { content?: unknown }
            }>
          }
          inspect(json)
          content = normalizeMessageContent(
            json.choices?.[0]?.message?.content || json.choices?.[0]?.delta?.content,
          )
        } catch {
          const stripped = fallbackText
            .split(/\r?\n/)
            .map((line) => line.trim().replace(/^data:\s*/, ''))
            .filter((line) => line && line !== '[DONE]')
            .join('\n')
            .trim()
          content = stripped
        }
      }
    }

    if (!content.trim()) throw new Error('medical LLM stream did not include content')
    return check(content)
  } finally {
    recordUsage(request, usage)
  }
}

const buildBody = (
  settings: ProviderSettings,
  options: RequestOptions,
  variant: { responseFormat: 'json_object' | ''; stream: boolean },
) => {
  const body: Record<string, unknown> = {
    model: settings.model,
    messages: options.messages,
    temperature: options.temperature,
    stream: variant.stream,
  }

  if (
    settings.provider === 'ant_ling' &&
    settings.baseUrl === 'https://api.ant-ling.com/v1' &&
    ['Ling-3.2-flash', 'Ling-3.2-air'].includes(settings.model)
  ) {
    body.thinking = { type: 'disabled' }
    if (variant.stream) body.stream_options = { include_usage: true }
  } else if (
    (settings.provider === 'ant_ling' && settings.model === 'Ling-3.2-flash') ||
    (settings.provider === 'dtmaas' && settings.model === 'lingsante-3.1-flash')
  ) {
    body.enable_thinking = false
  } else if (settings.provider === 'ant_ling' || /ant/i.test(settings.model)) {
    body.chat_template_kwargs = { enable_thinking: false }
  }

  if (variant.responseFormat) {
    body.response_format = { type: variant.responseFormat }
  }
  if (options.maxTokens) {
    body.max_tokens = options.maxTokens
  }

  return JSON.stringify(body)
}

const getRequestVariants = (settings: ProviderSettings, options: RequestOptions) => {
  const responseFormat = options.responseFormat ?? settings.responseFormat
  const stream = options.stream ?? settings.stream
  if (options.disableFallbackVariants) return [{ responseFormat, stream }]

  const variants = [
    { responseFormat, stream },
    { responseFormat: '' as const, stream },
    { responseFormat: '' as const, stream: false },
  ]

  return variants.filter(
    (variant, index) =>
      variants.findIndex(
        (item) => item.responseFormat === variant.responseFormat && item.stream === variant.stream,
      ) === index,
  )
}

export const requestMedicalChatCompletion = async (options: RequestOptions) => {
  const settings = getProviderSettings(options.purpose)
  if (!settings) return null
  recordMedicalCall()
  options = {
    ...options,
    messages: appendExpertKnowledge(options.messages, options.expertKnowledgeModules),
  }

  const metrics = medicalLlmUsageStorage.getStore()
  const priorFailure = metrics && reportFailures.get(metrics)
  if (priorFailure) throw priorFailure
  const requestUsage: MedicalLlmRequestUsage | null = metrics
    ? {
        ...emptyCounts(),
        id: ++medicalLlmRequestSeq,
        provider: settings.provider,
        model: settings.model,
        startedAt: new Date().toISOString(),
        variantsTried: 0,
        httpAttempts: 0,
        success: false,
      }
    : null
  const requestStartedAt = Date.now()
  if (metrics && requestUsage) {
    metrics.logicalRequests += 1
    metrics.requests.push(requestUsage)
  }

  const variants = getRequestVariants(settings, options)
  const maxAttempts =
    options.expertKnowledgeModules?.length === 0
      ? Math.max(1, Math.min(options.maxAttempts ?? 1, 2))
      : Math.max(1, options.maxAttempts ?? 3)
  let lastError = ''
  let finalError = ''
  let finishRecheck: (() => void) | undefined

  try {
    for (const variant of variants) {
      const body = buildBody(settings, options, variant)
      if (requestUsage) requestUsage.variantsTried += 1

      let attemptLimit = maxAttempts
      for (let attempt = 0; attempt < attemptLimit; attempt += 1) {
        await waitForSlot(settings.baseUrl)
        const recheck = metrics && quotaRechecks.get(metrics)
        if (recheck && !finishRecheck) {
          await recheck
          await waitForSlot(settings.baseUrl)
        }
        // Stop queued siblings after a terminal billing or credentials failure.
        // A later submission starts a fresh metrics scope.
        const failure = metrics && reportFailures.get(metrics)
        if (failure) throw failure
        if (metrics) metrics.httpRequests += 1
        if (requestUsage) requestUsage.httpAttempts += 1
        let response: Response
        try {
          response = await fetch(`${settings.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${settings.apiKey}`,
              'Content-Type': 'application/json',
            },
            body,
            signal: AbortSignal.timeout(options.timeoutMs || settings.timeoutMs),
          })
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error)
          if (attempt < maxAttempts - 1) {
            await sleep(500 * (attempt + 1))
            continue
          }
          break
        }

        if(options.feeCapture){
          try{await options.feeCapture(body,response.status,await response.clone().text())}
          catch{console.warn('Unable to retain fee evidence')}
        }
        if (!response.ok) {
          const responseBody = sanitizeProviderError(await response.text())
          lastError = `${settings.provider} ${settings.model} request failed: ${response.status} ${responseBody.slice(0, 500)}`
          if (response.status === 402 && metrics && requestUsage &&
              !reportFailures.has(metrics) && !metrics.requests.some((r) => r.quotaRecheckId)) {
            const id = quotaRejection(settings, responseBody)
            const delay = retryDelay(response.headers.get('retry-after'), 1)
            if (id && delay <= 10000) {
              requestUsage.quotaRecheckId = id
              quotaRechecks.set(metrics, new Promise<void>((resolve) => { finishRecheck = resolve }))
              await sleep(delay)
              attemptLimit = attempt + 2
              continue
            }
          }
          if ([401, 402, 403].includes(response.status)) {
            const err = new Error(lastError)
            if (metrics) reportFailures.set(metrics, err)
            throw err
          }
          if (response.status === 429) {
            const until = Date.now() + retryDelay(response.headers.get('retry-after'), attempt)
            rateLimitedUntil.set(
              settings.baseUrl,
              Math.max(until, rateLimitedUntil.get(settings.baseUrl) ?? 0),
            )
          }
          if (attempt < maxAttempts - 1 && retryableStatuses.has(response.status)) {
            if (response.status !== 429) await sleep(500 * (attempt + 1))
            continue
          }
          break
        }

        try {
          const content = await readChatCompletionContent(
            response,
            options.requireComplete,
            requestUsage,
          )
          if (requestUsage) requestUsage.success = true
          return content
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error)
          if (lastError === 'Incomplete medical response') break
          if (attempt < maxAttempts - 1) continue
          break
        }
      }
    }

    finalError = lastError || `${settings.provider} ${settings.model} request failed`
    throw new Error(finalError)
  } catch (error) {
    finalError = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    if (metrics && finishRecheck) {
      quotaRechecks.delete(metrics)
      finishRecheck()
    }
    if (metrics && requestUsage) {
      requestUsage.durationMs = Date.now() - requestStartedAt
      if (requestUsage.success) {
        metrics.successfulLogicalRequests += 1
      } else {
        metrics.failedLogicalRequests += 1
        requestUsage.error = sanitizeProviderError(finalError).slice(0, 500)
      }
    }
  }
}
