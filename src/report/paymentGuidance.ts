import type { ArchiveIntake } from './archiveReadiness.js'
import type { GeneratedReport } from './types.js'
import { patientCopy, patientLanguage } from './patientContext.js'

// A company selection is not an insurance determination. Never put insurer
// names, member numbers, percentages or coverage promises in shared knowledge.
export function declaredPlan(input?: Pick<ArchiveIntake, 'insurance' | 'chiefComplaint' | 'careNeedOther'>) {
  const selected = input?.insurance?.normalize('NFKC').trim()
  if (selected)
    return !/^(?:无(?:保险|医保|商保)?|自费|没有保险|无保险\s*\/\s*自费|不确定|unknown|none|uninsured|no (?:medical |health )?insurance(?:\s*\/\s*self[- ]pay)?|self[- ]pay|not sure|n\/a)$/i.test(
      selected,
    )
  const inquiry = [input?.chiefComplaint, input?.careNeedOther].filter(Boolean).join(' ')
  if (
    /无(?:商业|医疗)?保险|没有(?:商业|医疗)?保险|无保单|纯自费|不使用保险|未投保|\b(?:no (?:health |medical )?insurance|not insured|without insurance|uninsured|no coverage)\b/iu.test(
      inquiry,
    )
  )
    return false
  return /(?:已(?:经)?投保|已购买.{0,12}(?:医疗险|保险)|(?:我有|持有|本人的).{0,14}(?:保险|保单|医疗险)|我的保险|本人参保)|\b(?:my (?:health |medical )?(?:insurance|policy)|i (?:am insured|have (?:an? )?(?:health |medical )?(?:insurance|policy|coverage)))\b/iu.test(
    inquiry,
  )
}

// Use the existing budget reminder in the web view and PDF. The internal
// marker survives a reopen but is not part of the public contract.
export function reflectPaymentChoice(report: GeneratedReport, locale: string, input?: ArchiveIntake) {
  const given = input?.insurance?.trim()
  const interested = given ? declaredPlan(input) : report.checkInsurance === true || declaredPlan(input)
  delete report.checkInsurance
  const b = report.aning?.budget
  if (!b || !patientLanguage(locale)) return
  const team = report.aning.team
  // Payment guidance is based on the intake. Even a professionally
  // reviewed report cannot grant cover or promise admission. Keep travel
  // insurance as a separate trip expense, not a medical payer.
  if (team && (locale === 'zh' || locale === 'en')) {
    const zh = locale === 'zh'
    if (!interested) {
      // A travel-policy allowance is a trip expense. It does not establish
      // that the patient has a medical payer or needs a direct billing check.
      for (const row of b.living ?? []) {
        if (!/签证|旅行险|旅行保险|visa|travel insurance/i.test(row.item)) continue
        if (
          /保险是否覆盖|核保|理赔|既往症|住院报销|claims? processing|existing conditions|confirm (?:your )?coverage|reimburs/i.test(
            row.note,
          )
        )
          row.note = zh
            ? '按一次出行预留。是否需要签证和旅行保险、停留天数都会影响这笔支出。'
            : 'An allowance for one trip. Costs depend on your visa requirements, travel insurance and length of stay.'
      }
    }
    const insurance =
      /医疗保险|医保|商保|保险公司|保单|投保|核保|直付网络|理赔|\b(?:insurer|medical insurance|health insurance|policy|coverage|insurance plan|insurance eligibility|direct billing)\b/i
    if (team.requiredRecords && insurance.test(team.requiredRecords))
      team.requiredRecords = zh
        ? '可先把已有资料的清单发给协调员，确认能否受理、是否需要翻译以及评估费用。'
        : 'Share a list of your records with the coordinator to check whether a review is possible, what needs translation and how much the review costs.'
    if (
      !team.quoteNote || insurance.test(team.quoteNote) ||
      /(?:住院|检查|床位|药费|治疗|本次按).{0,40}(?:另计|另付|另收|另列|自费估算)|(?:hospital|tests?|admission|medicines?|treatment).{0,45}(?:extra charge|charged separately|may cost extra)/i.test(team.quoteNote) ||
        /(?:本次服务|本次评估|本次仅含|评估费|专科讨论|(?:this|the) (?:service|review fee|assessment fee)).{0,120}(?:不含|包含|含初诊|包括|covers?|includes?|excludes?)/i.test(
          team.quoteNote,
        )
    )
      team.quoteNote = zh
        ? '申请专业报告前，请协调员说明评估费包含哪些服务。到院后的检查和治疗费由医院另行核算。'
        : 'Before ordering a professional report, ask the coordinator what the review fee covers. The hospital will calculate its charges for tests and treatment separately.'
    if (!interested && team.costFactors && insurance.test(team.costFactors))
      team.costFactors = zh
        ? '需要补做的检查、服务范围和到院次数都会影响自费预算。'
        : 'Further tests, services and the number of visits can change your self-pay budget.'
  }
  if (!interested || !b.patientReminders?.length) return
  const note = patientCopy(locale)(
    '以上按自费估算，尚未扣除保险赔付。预约前请用具体保单确认在中国就医的保障范围、事先审批要求和个人承担的费用。',
    'These costs are before any insurance payment. Before booking, check your policy for planned care in China, prior approval and your share of the bill.',
    'Os valores não descontam o seguro. Antes de agendar, confirme a cobertura para tratamento programado na China, a autorização prévia e a sua parte da conta.',
    'Biaya ini belum dikurangi pembayaran asuransi. Sebelum memesan, periksa manfaat untuk perawatan terencana di Tiongkok, persetujuan awal dan biaya pribadi.',
    'Anggaran ini belum ditolak bayaran insurans. Sebelum menempah, semak perlindungan bagi rawatan terancang di China, kelulusan awal dan bahagian yang perlu anda bayar.',
  )
  const current = b.patientReminders[0]
  if (!current || current.includes(note)) return
  const end = /[。.！!?？]$/u.test(current) ? '' : locale === 'zh' ? '。' : '.'
  const prefix =
    /^(?:按自费估算|这些是自费估算|[Tt]hese are self-pay estimates for international patients)[.。]?$/u.test(
      current,
    )
      ? ''
      : current + end + (locale === 'zh' ? '' : ' ')
  b.patientReminders[0] = prefix + note
  b.reminders = b.patientReminders.slice()
}
