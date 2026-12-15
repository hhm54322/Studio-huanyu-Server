import assert from 'node:assert/strict'
import { config } from '../config.js'
import { requestMedicalChatCompletion } from '../report/medicalLlmProvider.js'

assert.ok(config.medicalLlmApiKey, 'Set MEDICAL_LLM_API_KEY before testing')
for (const stream of [true, false]) {
  const result = await requestMedicalChatCompletion({
    messages: [{ role: 'user', content: '只返回一个 JSON 对象，status 值为 ok。' }],
    temperature: 0.1, maxTokens: 512, stream, responseFormat: 'json_object',
    maxAttempts: 1, disableFallbackVariants: true, timeoutMs: 30000,
  })
  assert.ok(result)
  assert.equal(JSON.parse(result).status, 'ok')
  console.log(config.medicalLlmModel, stream ? 'stream' : 'non-stream', 'JSON OK')
}
