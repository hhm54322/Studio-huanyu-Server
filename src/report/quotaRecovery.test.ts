import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.HUANYU_ENV_FILE = '/dev/null'
process.env.MEDICAL_LLM_API_KEY = 'unit-test'
process.env.MEDICAL_LLM_BASE_URL = 'https://api.ant-ling.com/v1'
process.env.MEDICAL_LLM_PROVIDER = 'ant_ling'
const {
  createMedicalLlmUsageMetrics: create,
  runWithMedicalLlmUsageMetrics: run,
  requestMedicalChatCompletion: chat,
  summarizeMedicalLlmUsageMetrics: summarize,
} = await import('./medicalLlmProvider.js')

const options = { messages: [], temperature: 0, maxAttempts: 1, disableFallbackVariants: true }
const denial = {
  id: 'test-request-111',
  error: { code: 402, type: 'balance_insufficient' },
}
const reject = () => Response.json(denial, { status: 402 })
const ok = () => Response.json({
  choices: [{ message: { content: '{}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 100, completion_tokens: 23 },
})

test('recheck one unmetered Ling quota rejection per report with identical model and body', async (t) => {
  const bodies: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    bodies.push(init.body)
    return bodies.length === 2 ? ok() : reject()
  })
  const m = create()
  await run(m, async () => {
    assert.equal(await chat({ ...options, purpose: 'patient-copy' }), '{}')
    await assert.rejects(chat(options), /request failed: 402/)
    await assert.rejects(chat(options), /request failed: 402/)
  })
  assert.equal(bodies.length, 3)
  assert.equal(bodies[0], bodies[1])
  const row = summarize(m)
  assert.equal(row.requests[0].quotaRecheckId, denial.id)
  assert.equal(row.quotaRecheck?.recovered, true)
  assert.equal(row.quotaRecheck?.providerRequestId, denial.id)
  assert.equal(row.httpRequests, 3)
  assert.equal(row.logicalRequests, 2)
  assert.equal(row.reportedResponses, 1)
  assert.equal(row.outputTokens, 23)
})

test('a persistent denial stops queued work even with other variants enabled', async (t) => {
  let count = 0
  t.mock.method(globalThis, 'fetch', async () => { count++; return reject() })
  const m = create()
  await run(m, async () => {
    const starts = [chat({ ...options, disableFallbackVariants: false }), chat(options)]
    await Promise.all(starts.map((p) => assert.rejects(p, /request failed: 402/)))
    await assert.rejects(chat(options), /request failed: 402/)
  })
  assert.equal(count, 2)
  assert.equal(summarize(m).quotaRecheck?.recovered, false)
  assert.equal(summarize(m).reportedResponses, 0)
})

test('do not resubmit auth failures, billable replies or unknown denials', async (t) => {
  const replies = [
    Response.json(denial, { status: 401 }),
    Response.json(denial, { status: 403 }),
    Response.json({ ...denial, usage: { prompt_tokens: 40 } }, { status: 402 }),
    Response.json({ ...denial, error: { code: 402, type: 'other' } }, { status: 402 }),
    Response.json(denial, { status: 402, headers: { 'retry-after': '300' } }),
  ]
  t.mock.method(globalThis, 'fetch', async () => replies.shift()!)
  for (const status of [401, 403, 402, 402, 402]) {
    const m = create()
    await assert.rejects(run(m, () => chat(options)), new RegExp('request failed: ' + status))
    assert.equal(m.httpRequests, 1)
  }
})
