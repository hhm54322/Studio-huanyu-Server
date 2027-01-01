import { briefVoice, briefSafety } from './patientGuide.js'
import { recordRepair, requestMedicalChatCompletion } from './medicalLlmProvider.js'
import { outputLanguage } from './reportLocale.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { z } from 'zod'

// Isolate text-only repairs from the full object. The model may not change
// a treatment, an institution, an amount, the order of countries or a score.
type Row = Record<string, unknown>
export async function repairDescriptions(
  candidate: Row,
  locale: ReportSubmissionInput['locale'],
  chat = requestMedicalChatCompletion,
) {
  const targets: { row: Row; field: string; context: unknown }[] = []
  const add = (row: Row, field: string, context: unknown) => {
    if (typeof row[field] !== 'string' || !row[field].trim()) targets.push({ row, field, context })
  }
  if (candidate.standardDescription || candidate.standardNote)
      add(candidate, 'standard', [
        candidate.standardDescription,
        candidate.standardNote,
        candidate.course,
      ])
  if (candidate.alternativeDescription || candidate.alternativeNote)
      add(candidate, 'alternative', [candidate.alternativeDescription, candidate.alternativeNote])
  if (!targets.length) return
  recordRepair('budget')
  const slots = targets.map(({ field, context }, i) => ({ i, field, context }))
  const output = z.object({
    values: z.array(z.string().trim().min(1).max(150)).length(targets.length),
  })
  const answer = await chat({
    expertKnowledgeModules: [],
    temperature: 0.1,
    maxTokens: Math.min(3800, 150 + 60 * targets.length),
    stream: false,
    timeoutMs: 24000,
    maxAttempts: 1,
    responseFormat: 'json_object',
    requireComplete: true,
    disableFallbackVariants: true,
    messages: [
      {
        role: 'system',
        content:
          [briefVoice(locale), briefSafety(locale,false), outputLanguage(locale),
            '只返回一个含values数组的对象，按slots顺序每项一个非空字符串。保留原就医目的、阶段及方法。standard与alternative只提取原方案简称，初诊用具体咨询名称。禁止增加新疗法、数字或费用。'].filter(Boolean).join(' '),
      },
      { role: 'user', content: JSON.stringify({ slots, requiredLength: targets.length }) },
    ],
  })
  const parsed = output.parse(
    JSON.parse((answer ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')),
  )
  if (
    parsed.values.some((v) =>
      /https?:|[%％]|保证|治愈|最好|第一|^\W*(?:null|undefined)\W*$/i.test(v),
    )
  )
    return
  targets.forEach(({ row, field }, i) => {
    row[field] = parsed.values[i]
  })
}
