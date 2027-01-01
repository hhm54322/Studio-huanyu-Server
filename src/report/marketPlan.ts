import type { z } from 'zod'
import type { estimate } from './aningBudget.js'
import { world } from './aningSchema.js'
import { marketCurrency } from './routeReview.js'
import { patientCopy, phaseCopy, treatmentStage, type PatientLanguage } from './patientContext.js'
import { budgetScope, comparisonRows } from './comparisonScope.js'
import { countryQuestions } from './patientComparison.js'
import { clinicalDetails } from './clinicalDetails.js'
import { marketName } from './clinicalNames.js'
import { describeMarket, guideFor } from './pricing/marketAccess.js'
import { publishedGuides } from './pricing/clinicPublication.js'

// Region selection chooses a comparison market, not a quote or a clinic.
// Only first-party sources may populate local-currency prices on public read.
const destinations: Record<string, string> = {
  north_america: '美国',
  europe: '英国',
  southeast_asia: '新加坡',
  japan_korea: '日本',
  middle_east: '阿联酋',
  australia_new_zealand: '澳大利亚',
}
export function marketPlan(b: z.infer<typeof estimate>, regions: string[], lang: PatientLanguage) {
  const tx = patientCopy(lang)
  const choices = [
    ...new Set([
      '中国',
      ...regions.filter((k) => Object.hasOwn(destinations, k)).map((k) => destinations[k]),
    ]),
  ]
  const service = choices.flatMap((country) => ['常规', '备选'].map((kind) => ({ country, kind })))
  const prices = tx(
    '同一项服务的自费预算才适合对比，交通和住宿另计。',
    'Compare self-pay prices for the same care. Travel and accommodation are separate.',
    'Compare o mesmo serviço particular. Viagem e hospedagem são separadas.',
    'Bandingkan biaya mandiri untuk layanan yang sama. Perjalanan dan penginapan dihitung terpisah.',
    'Bandingkan kos bayaran sendiri untuk perkhidmatan yang sama. Perjalanan dan penginapan dikira berasingan.',
  )
  const access = tx(
    '可先发来现有资料，了解初诊和必要检查能否安排在同一次行程。',
    'Ask whether a first visit and any necessary tests can take place on the same trip.',
    'Pergunte se a consulta e os exames necessários podem ocorrer na mesma viagem.',
    'Tanyakan apakah konsultasi dan pemeriksaan dapat diatur dalam satu perjalanan.',
    'Tanya sama ada konsultasi dan ujian boleh diatur dalam satu perjalanan.',
  )
  const routes = comparisonRows(service, b).map(({ country, method, kind, scope }) => {
    const secondary = kind === '备选'
    const phase = budgetScope({ standard: method, standardNote: scope, medical: secondary ? [] : b.medical })
    const stage = phase === 'treatment' ? treatmentStage(method) : phase
    const details = clinicalDetails(method, stage, lang, b.disease)
    const fallback = phaseCopy(stage, lang)
    const currency = marketCurrency(country) || ''
    const [experience, wait] = countryQuestions(currency, lang)
    const row = {
      country: marketName(country, lang),
      currency,
      method,
      local: null,
      usd: null,
      days: null,
      scores: Array(5).fill(null),
      tech: details?.tech || (secondary ? b.alternativeDescription : b.standardDescription) || method,
      outcome: details?.outcome || fallback.outcome,
      experience,
      wait: country === '中国' ? access : wait,
    }
    const id = guideFor(row)
    if (id && publishedGuides([id]).length) {
      const entry = describeMarket(id, lang)
      row.wait = entry.arrangement
      row.experience = entry.preparation
    }
    return row
  })
  return world.parse({
    routes,
    warning: prices,
    waitSummary: access,
    interpretation: [prices, access, phaseCopy(treatmentStage(b.standard), lang).decision],
  })
}
