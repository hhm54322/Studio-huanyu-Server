import type { GeneratedReport } from '../types.js'
import { livingNames } from './living.js'
import { precisionClaim, unprovenPriceBasis } from './feeText.js'

type Data = GeneratedReport['aning']
type Budget = Data['budget']
const copy = {
  zh: {
    basis: '本次按所列项目估算自费支出，实际收费以接诊机构的方案为准。',
    factor: '已有资料能否直接使用，会影响需要补做的检查和费用。',
    condition: '若涉及{items}，先确认是否需要、是否另收费。',
    separate: '本次只计入表内项目，后续治疗按实际方案另算。',
  },
  en: {
    basis: 'The estimate covers the self-pay services listed. Your provider will confirm the actual fees.',
    factor: 'The cost of further tests depends on which of your existing results the team can use.',
    condition: 'If applicable, check for additional charges for {items}.',
    separate: 'This estimate covers the listed services. Further treatment depends on your care plan.',
  },
  id: {
    basis: 'Perkiraan ini mencakup biaya pribadi untuk layanan yang tercantum. Fasilitas kesehatan akan memastikan biayanya.',
    factor: 'Biaya pemeriksaan tambahan tergantung pada hasil pemeriksaan sebelumnya yang masih dapat digunakan.',
    condition: 'Tanyakan apakah {items} diperlukan dan dikenai biaya tambahan.',
    separate: 'Perkiraan ini hanya mencakup layanan yang tercantum. Biaya pengobatan selanjutnya mengikuti rencana dokter.',
  },
  ms: {
    basis: 'Anggaran ini meliputi bayaran sendiri untuk perkhidmatan yang disenaraikan. Pihak hospital akan mengesahkan caj sebenar.',
    factor: 'Kos pemeriksaan tambahan bergantung pada keputusan ujian terdahulu yang boleh digunakan.',
    condition: 'Semak sama ada {items} diperlukan dan dikenakan caj tambahan.',
    separate: 'Anggaran ini hanya meliputi perkhidmatan yang disenaraikan. Kos rawatan seterusnya bergantung pada pelan rawatan.',
  },
  pt: {
    basis: 'A estimativa cobre os serviços indicados em regime particular. A instituição confirmará os valores.',
    factor: 'O custo de novos exames depende dos resultados anteriores que a equipe puder utilizar.',
    condition: 'Confirme se há necessidade e cobrança adicional para {items}.',
    separate: 'Esta estimativa inclui os serviços indicados. O tratamento posterior depende do plano médico.',
  },
}

const key = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, '')
const metadata = /https?:|www\.| · |核对资料|^可行性评分|^Model feasibility/i
const replaced = /已从合计中剔除|charge falls outside|cobrança fora do âmbito|di luar (?:cakupan|skop)|^按条件另计|^Conditional extra|^Total medical|^医疗与生活合计/i
const currency = /[¥￥$]|\b(?:CNY|RMB|USD)\s*[\d.,]+|\d\s*元/i

// The clinical plan retains every condition and its trigger for pricing review.
// The public report has three notes, not a second ledger of unconfirmed charges.
// Never move an incomplete required service out of the primary ledger here.
export function patientScope(data: Data | undefined, locale: string) {
  const b = data?.budget
  if (!b?.standard || !Array.isArray(b.medical) || !Array.isArray(b.reminders) ||
      !Object.hasOwn(copy, locale)) return
  const t = copy[locale as keyof typeof copy]
  livingNames(b, locale as keyof typeof copy)
  if (b.planComparison === b.standardNote || b.planComparison === b.alternativeNote)
    delete b.planComparison
  const original = b.patientReminders ?? b.reminders.filter(s => !metadata.test(s))
  const usable = original.slice(0, 3).map((text,i) => {
    const s=(text || '').trim().replace(new RegExp('^'+(i+1)+'[.、)]\\s+'),'')
      .replace(/^(?:不含项目|除外项)[：:]\s*(?=不含|不包括)/,'')
    return !s || replaced.test(s) || currency.test(s) || /https?:|www\./i.test(s) ||
      precisionClaim.test(s) || unprovenPriceBasis.test(s) ? '' : s
  })
  const notes = [usable[0] || t.basis, usable[1] || t.factor, usable[2] || '']

  const pending: string[] = []
  const priced: NonNullable<Budget['extras']> = []
  for (const row of b.extras ?? []) {
    const proof = data?.pricing?.optionalPrices?.filter(r => r.item === row.item)
    if (row.cny && proof?.length === 1 && proof[0].digest && proof[0].checkedAt &&
        row.cny.every((n,i) => n === proof[0].cny[i])) {
      priced.push(row)
      continue
    }
    const item = row.item.replace(/[.。]+$/, '').trim()
    const token = key(item)
    if (!token || currency.test(item) || /https?:|www\./i.test(item) ||
        pending.some(s => key(s) === token) || key(notes[2]).includes(token)) continue
    // Expand a known exclusion in place, retaining the original coverage.
    // A substring of a broader charge is never sufficient to mark it priced.
    if (locale === 'zh' && /^不含(?:项目[：:]?)?/.test(notes[2])) {
      const base = item.replace(/^(?:同步(?=化疗$)|普通病房(?=住院$)|额外(?=PET[-/]CT$))/, '')
      const parts = notes[2].split(/([、，。])/)
      const i = parts.findIndex(s => s.replace(/^不含(?:项目[：:]?)?/,'') === base)
      if (i >= 0 && base !== item) {
        parts[i] = parts[i].replace(base, item)
        notes[2] = parts.join('')
        continue
      }
    }
    pending.push(item.replace(/^\p{Lu}(?=\p{Ll})/u, initial=>initial.toLocaleLowerCase(locale)))
  }
  if (b.extras) b.extras = priced
  if (pending.length) {
    const list = new Intl.ListFormat(locale, { type: pending.some(item=>/或|\bor\b|\bou\b|\batau\b/i.test(item)) ? 'conjunction':'disjunction', style: 'long' }).format(pending)
    const statement = t.condition.replace('{items}', () => list)
    notes[2] = [notes[2], statement].filter(Boolean).join(locale === 'zh' ? '' : ' ')
  }
  b.patientReminders = [notes[0],notes[1],notes[2] || t.separate]
  // Never include the audit trail with obsolete totals in a patient download.
  b.reminders = [...b.patientReminders]
}
