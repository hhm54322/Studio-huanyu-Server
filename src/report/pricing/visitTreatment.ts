import { specifiesSite } from '../archiveStage.js'
import { caseFacts } from '../caseFacts.js'
import {
  positiveRequests,
  treatmentBudgetRequested,
  visitHeading,
  outpatientCharge,
  groupConsultation,
  operationService,
  hospitalStay,
} from '../serviceScope.js'
import { insuredAmount } from './selfPay.js'
import type { Budget } from '../patientContext.js'

type Charge = Budget['medical'][number]
type Options = Pick<
  Budget,
  'standard' | 'standardNote' | 'alternative' | 'alternativeNote' | 'alternativeCny' | 'medical'
> &
  Partial<
    Pick<
      Budget,
      | 'course'
      | 'standardDescription'
      | 'alternativeDescription'
      | 'alternativeBasis'
      | 'planComparison'
      | 'costAdvice'
      | 'reminders'
      | 'patientReminders'
      | 'extras'
      | 'schedule'
      | 'singlePlan'
      | 'screeningOffers'
    >
  >

const aftercare = /术后|辅助|post[- ]?operative|adjuvant/i
const drug =
  /用药|药品|化疗|内分泌治疗|靶向|药物|\b(?:medicine|medication|chemotherapy|targeted therapy|endocrine therapy|drug)\b/i
const packagePrice =
  /打包|一口价|整包|套餐|包干|总费用|总价|全包|打折|赠送|\b(?:package|bundle[d]?|all[- ]inclusive|total cost|discount|deposit)\b/i
const visitOnly =
  /仅含|只含|只计|单次门诊|仅计|仅限|仅覆盖|只覆盖|不含[^。；]{0,90}手术|\bonly\b|excludes? (?:the )?(?:operation|surgery)/i
function operationName(service: string) {
  // A trailing eligibility assumption belongs to the same line. A fee
  // for deciding *whether* to operate never qualifies as an operation.
  const stem = service
    .replace(/\s*(?:（(?:若|如|按|假设)[^（）]+）|\((?:if |assuming |when )[^()]+\))\s*$/i, '')
    .trim()
  return operationService.test(stem) &&
    !hospitalStay.test(stem) &&
    !/术前|术后|麻醉|手术室|耗材|器械|会诊|咨询|评估|定位|复核|是否|择一|或|适应证|护理|随访|检查|pre[- ]?op|post[- ]?op|anaesth|anesth|consult|assessment|opinion|supply|supplies|evaluation|hospital stay|review|\bor\b/i.test(
      stem,
    )
    ? stem
    : ''
}
// Check a stated procedure, not just a disease family or a generic
// request for surgery. A bill for a different resection is not usable.
function sameProcedure(item: string, request: string) {
  const normal = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '')
  const root = normal(item).replace(/(?:手术|术)?(?:费用|费)?$/u, '')
  const subject = normal(positiveRequests(request).join(' '))
  if (!subject) return false
  for (const [a, b] of [
    [/左(?:侧)?|left/i, /右(?:侧)?|right/i],
    [/单侧|一侧|unilateral/i, /双侧|两侧|bilateral/i],
    [/开放式|开胸|开腹|\bopen\b/i, /腹腔镜|胸腔镜|微创|\b(?:vats|laparoscop\w*|thoracoscop\w*|keyhole)\b/i],
    [/局部|部分|partial|subtotal/i, /全切|全胃|根治性|\b(?:total|radical)\b/i],
  ]) {
    if ((a.test(item) && b.test(request)) || (b.test(item) && a.test(request))) return false
  }
  const operation = root.match(/[\u3400-\u9fff]{1,12}(?:切除|置换|搭桥|减压|内固定|融合|移植)$/u)?.[0]
  if (operation) {
    const term = operation.replace(/^(?:胸腔镜下?|腹腔镜下?|内镜下|微创|机器人|辅助|开放式|开胸|开腹)+/, '')
    return term.length >= 3 && !/^(?:肿瘤|病灶|手术|病变|部分|局部|彻底)切除$/.test(term) && subject.includes(term)
  }
  const named = item.match(
    /\b(?:lobectomy|segmentectomy|pneumonectomy|lumpectomy|mastectomy|pancreaticoduodenectomy|gastrectomy|colectomy|(?:hip|knee) (?:arthroplasty|replacement)|whipple)\b/i,
  )
  return named
    ? subject.includes(normal(named[0]))
    : root.length > 4 &&
        !/^(?:微创|根治|肿瘤|病灶|病变)(?:外科)?手术$|^(?:open|robotic|minimallyinvasive|tumou?r|cancer)?(?:surgery|operation|resection)$/i.test(
          root,
        ) &&
        subject.includes(root)
}
// An itemised room charge, drug, supply or monitoring fee is not
// inpatient care. Partial tariffs must keep their original scope.
function admissionCare(item: string) {
  if (!hospitalStay.test(item) || operationName(item)) return false
  const name = item.replace(/\s*[（(][^()（）]+[)）]\s*$/u, '')
  return (
    /住院(?:与|及|和|费|照护|护理|治疗|管理|开支)|围手术期(?:护理|处理|照护|管理)|\b(?:inpatient (?:stay|care|fees?|charges?)|hospital stay|ward care)\b/i.test(
      name,
    ) &&
    !/床位|药品|住院药|住院用药|检查|补贴|陪护|重症|耗材|仅含|单项|押金|住院前|术前评估|\b(?:bed|room|medication|supply|deposit|icu|assessment|only)\b/i.test(
      item,
    )
  )
}

function namesSite(value?: string) {
  if (!value) return false
  // Do not mistake a generic qualifier for a named tariff issuer.
  return specifiesSite(
    value.replace(
      /(?:不同|各家|各|所在|就诊|接诊|不同等级的?)医院|\b(?:at|by|depending on) (?:the )?hospital\b|\b(?:and |the )hospital care\b/gi,
      '',
    ),
  )
}

function equalCharge(a: Charge['cny'], b: Charge['cny']) {
  return !!a && !!b && a[0] === b[0] && a[1] === b[1]
}

// Some provider drafts contain two independent visit options followed by
// separately named operating and ward charges, even though the headings
// describe visits only. Split only fully identifiable episodes from that
// one bill. Never infer a treatment price from a visit, mix a named site's
// fees, split a package, or accept a partial match on the second option.
export function splitVisitTreatment(b: Options, lang: string, request: string) {
  if (
    (lang !== 'zh' && lang !== 'en') ||
    !visitHeading(b.standard) ||
    !outpatientCharge.test(b.standard) ||
    !visitOnly.test(b.standardNote) ||
    !groupConsultation.test(b.alternative) ||
    !b.medical?.length ||
    b.screeningOffers ||
    b.singlePlan ||
    (b.alternativeBasis && b.alternativeBasis !== 'independent') ||
    [b.standard, b.alternative, b.standardNote, b.alternativeNote].some(namesSite) ||
    !treatmentBudgetRequested(request) ||
    specifiesSite(request)
  )
    return false
  const facts = caseFacts(request)
  if (!facts.requested.includes('surgery') || facts.conflictingHistory) return false
  const priced = b.medical.filter((r) => r.cny)
  if (
    priced.some(
      (r) =>
        r.billing !== 'separate' ||
        !r.cny?.[0] ||
        packagePrice.test(r.item + ' ' + r.note) ||
        insuredAmount(r.item, r.note) ||
        namesSite(r.item) ||
        namesSite(r.note),
    )
  )
    return false
  const visit = priced.filter((r) => outpatientCharge.test(r.item) && !groupConsultation.test(r.item))
  const other = priced.filter((r) => groupConsultation.test(r.item))
  const admission = priced.filter((r) => admissionCare(r.item))
  const surgery = priced.filter((r) => !!operationName(r.item))
  const partition = [...visit, ...other, ...admission, ...surgery]
  if (
    visit.length !== 1 ||
    other.length > 1 ||
    admission.length !== 1 ||
    surgery.length !== 1 ||
    partition.length !== priced.length ||
    new Set(partition).size !== priced.length ||
    (other.length && !equalCharge(other[0].cny, b.alternativeCny))
  )
    return false
  const op = surgery[0],
    ward = admission[0]
  if (!sameProcedure(operationName(op.item), request)) return false
  if (
    hospitalStay.test(op.item + ' ' + op.note) ||
    /包括手术|含手术|手术操作|切除术|已计入|包含术式|(?:includes?|including|with|covers?) (?:the )?(?:operation|surgery|surgical (?:fee|procedure))|operating room/i.test(
      ward.item + ' ' + ward.note,
    )
  )
    return false
  const pending = b.medical.filter((r) => !r.cny)
  if (pending.some((r) => !aftercare.test(r.item) || !drug.test(r.item))) return false
  const second = other[0] ?? { item: b.alternative, note: b.alternativeNote, cny: b.alternativeCny }
  const extras = [...(b.extras ?? []), second, ...pending]
  if (extras.length > 16 || new Set(extras.map((r) => r.item)).size !== extras.length) return false
  const zh = lang === 'zh'
  const title = operationName(op.item)
  const notice = zh
    ? '若医生确认适合手术，以下按手术操作和住院照护两项估算。初诊另计。请向医院核对麻醉、耗材和用药各有哪些已包含。'
    : 'If your surgeon recommends this operation, these two charges cover the procedure and inpatient care. The first visit is separate. Ask which anaesthesia, supplies and medicines are included.'
  const later = zh
    ? '术后的进一步治疗要结合病理和恢复情况决定，费用另算。'
    : 'Further treatment depends on the surgical pathology and recovery. It is outside this estimate.'
  const choice = zh
    ? '初诊可以先讨论手术是否可行。若需要不同专科共同评估，再单独询问多学科会诊的收费。'
    : 'A first consultation can address whether surgery is an option. If several specialists need to review your case together, ask for a separate fee for that review.'
  const charges = zh
    ? '手术方式、使用的耗材和实际住院时间都会影响费用。'
    : 'The approach, supplies and length of admission can change the cost.'
  const compare = zh
    ? '初诊能帮你判断手术是否值得考虑。若决定在华手术，还要分别了解手术费和住院期间的开支。'
    : 'The consultation helps you decide whether to consider surgery. If you proceed, allow for both the operation and the hospital stay.'
  const notes = [notice, charges, later]
  Object.assign(b, {
    standard: zh ? title + '及住院照护' : title + ' and inpatient care',
    standardDescription: zh
      ? '请手术团队结合现有结果判断能否手术、适合哪种术式。' + later
      : 'Ask the surgical team to review whether surgery is appropriate and which approach fits your case. ' +
        later,
    standardNote: notice,
    course: zh ? '一次手术及相关住院' : 'One operation and admission',
    alternative: visit[0].item,
    alternativeCny: visit[0].cny,
    alternativeBasis: 'independent',
    alternativeDescription: choice,
    alternativeNote: b.standardNote,
    planComparison: compare,
    medical: [op, ward],
    extras: extras.map((r) => (r === second || pending.includes(r) ? { ...r, billing: 'conditional' } : r)),
    costAdvice: charges,
    reminders: notes,
    ...(b.patientReminders && { patientReminders: notes }),
  })
  if (b.schedule) {
    delete b.schedule.reviewOnly
    delete b.schedule.planningOnly
  }
  return true
}
