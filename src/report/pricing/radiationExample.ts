import { caseFacts } from '../caseFacts.js'
import { boneRadiationTopic, boneSchedules } from './clinicalResources.js'
import { outsideGeneralClinic } from './selfPay.js'
import { officeSheets, verifyTariffRows, currentReference, hasOtherSite } from './providerSheet.js'
import { paediatricRequest, statedAges } from './serviceTopics.js'
import { visible } from './projects.js'
import type { publicDocument } from './publicDocument.js'
import type { Evidence } from './catalog.js'
import type { Budget } from '../patientContext.js'

// This is one fully specified example of technical services, not a tariff
// for an admission or a prescription. All amounts come from one column
// of the same institution's public self-pay service list. An altered row
// invalidates the example even if another provider happens to match it.
export const ordinaryBeam = {
  url: officeSheets.xhVision.url,
  department: 'https://www.xinhuamed.com.cn/med/departments/flk.html',
  match: boneRadiationTopic,
  verify: ['上海交通大学医学院附属新华医院', '放疗科', '直线加速器', 'CT模拟定位', '姑息放疗'],
  zh: '上海新华医院普通收费标准，放疗模拟定位、计划制定与验证各一次，单部位适形光子线照射五次。其他项目另计。',
  en: 'Xinhua Hospital, Shanghai, standard rates for one simulation, one plan, one verification and five conformal photon sessions at one site. Excludes other services.',
} as const
const items = [
  ['013401020010000', '放疗模拟定位', '次', 880],
  ['013401010010000', '放疗计划制定', '次', 430],
  ['013401010020000', '放疗计划验证', '次', 108],
  ['013401030020000', '外照射治疗(光子线-适形)', '次', 950],
] as const
const sessions = 5
const total = items[0][3] + items[1][3] + items[2][3] + sessions * items[3][3]
type Reference = NonNullable<Evidence['references']>[number]

export async function readBeamExample(get: typeof publicDocument): Promise<Reference | null> {
  const [sheet, unit] = await Promise.all([get(ordinaryBeam.url), get(ordinaryBeam.department)])
  if (!verifyTariffRows(sheet.doc, items)) return null
  const page = visible(unit.doc).replace(/\s/g, '')
  if (!ordinaryBeam.verify.every((token) => page.includes(token))) return null
  return {
    id: 'xhBeam',
    url: ordinaryBeam.url,
    digest: sheet.digest,
    checkedAt: sheet.checkedAt,
    summary: ordinaryBeam.zh,
    summaryEn: ordinaryBeam.en,
    departmentProof: { url: ordinaryBeam.department, digest: unit.digest, checkedAt: unit.checkedAt },
  }
}

const rib = /肋骨|\bribs?\b/i
const iliac = /髂骨|\biliac\b/i
const offSpine = /非脊柱|\bnon[- ]?spinal\b|\bnon[- ]?spine\b/i
const severalSites =
  /多(?:发|个|处|靶|部位|根)|双侧|两(?:处|根|个|侧)|数处|(?:[二三四五六七八九十]+|[2-9]|[1-9]\d+)\s*(?:个)?(?:处|根|靶点|照射部位)|\b(?:both|multiple|several|bilateral|two|three|four|five|many) (?:\w+ ){0,2}(?:bones?|ribs?|sites?|areas?|lesions?|metastases)\b|\bribs\b/i
const noPain =
  /(?:无|没有|不伴|否认|并无|从未|未见|未感|未出现|不再|不觉)[^，。；！?]{0,8}(?:疼|痛)|无症状|(?:疼痛|骨痛|胸痛|肋痛).{0,7}(?:消失|已缓解|已消退)|\b(?:asymptomatic|painless|pain[- ]?free|no longer painful|pain (?:has |is )?(?:resolved|absent|gone|relieved))\b|\b(?:no|without|denies|deny|not|never|free of|don't have|doesn't have)\b[^,.;!?]{0,32}\bpain(?:ful)?\b/i
const pain = /疼痛|骨痛|胸痛|肋痛|痛感|肋骨疼|骨骼疼|\bpain(?:ful)?\b/i
const complexSite =
  /脊椎|(?<!非)脊柱|椎体|脊髓|马尾|骨折|神经压迫|脊柱不稳|\b(?:spine|spinal|vertebr\w*|fractur\w*|cord compression|cauda equina)\b/i
const otherTechnique =
  /再照射|术后放疗|立体定向|调强|质子|重离子|大分割|re.?irradiation|stereotactic|SBRT|SABR|IMRT|VMAT|proton|heavy ion|postoperative radi/i
const earlierCourse =
  /放疗后|放疗史|放过疗|(?:做过|既往|曾|接受过|已经|已行|完成过).{0,12}(?:放疗|放射治疗|照射)|(?:previous(?:ly)?|prior|had|received|underwent|completed|already|past)\b[^.;?!]{0,36}(?:irradiat|radiation|radiotherapy)|(?:irradiat\w*|radiation|radiotherapy) (?:before|previously|in the past|last )/i
const requestedSchedule =
  /[一二两三四五六七八九十百\d]+\s*个?(?:疗次|次|分次|分割)(?:照射|放疗|放射治疗)|(?:照射|放疗|放射治疗|分)[^。，；]{0,12}[一二两三四五六七八九十百\d]+\s*个?(?:疗次|次|分割)|\d\s*(?:c?Gy|fx)\b|\b(?:\d+|one|single|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)[ -]+(?:fractions?|sessions?|treatments?)\b/i
const excludesTreatment =
  /(?:只|仅)(?:咨询|询问|想了解|想问|做)?(?:初诊|评估|定位)|(?:不(?:用|要|愿|想|做|含|考虑|问|估算|需要|打算|接受|包括)|拒绝|排除)[^，。；]{0,9}(?:照射|放射治疗|放疗)|(?:consultation|assessment|planning) only|\b(?:no|without|excluding|declin\w*|refus\w*|not (?:considering|seeking|requesting)|don't want)\b[^.;,!?]{0,24}(?:radiotherapy|radiation|irradiation)/i

// This example covers a single symptomatic, non-spinal site. Unknown
// eligibility, a different schedule or an explicit exclusion must not
// silently turn into a five-session example.
function onePainfulSite(request: string) {
  const bones = Number(rib.test(request)) + Number(iliac.test(request))
  if (bones > 1 || (!bones && !offSpine.test(request))) return false
  if (!pain.test(request) || noPain.test(request)) return false
  if (complexSite.test(request.replace(/非脊柱|non[- ]?spin(?:al|e)/gi, ''))) return false
  const remaining = request
    .replace(/(?:没有|从未|未曾|尚未|未)(?:做过|接受过?|行)?(?:放疗|放射治疗|照射)|无放疗史/g, ' ')
    .replace(
      /\b(?:no (?:prior|previous)|(?:have |had )?never (?:had|received)) (?:radiation(?: therapy)?|radiotherapy|irradiation)\b/gi,
      ' ',
    )
  return ![severalSites, otherTechnique, earlierCourse, requestedSchedule, excludesTreatment].some((re) =>
    re.test(remaining),
  )
}
export function beamQuestion(request: string, dob?: string | null) {
  if (
    !boneRadiationTopic(request) ||
    !onePainfulSite(request) ||
    outsideGeneralClinic(request) ||
    paediatricRequest(dob, request) ||
    !/费用|价格|预算|多少钱|开支|\bcosts?\b|price|budget|how much/i.test(request)
  )
    return false
  const names = request
    .replace(/上海(?:交通大学医学院附属)?新华医院|(?:Shanghai )?Xinhua Hospital/gi, '')
    .replace(/推荐医院|医院推荐|哪家医院|recommended hospitals?|\bhospital stay\b/gi, '')
  if (hasOtherSite(names) || /复旦|华西|瑞金|协和|和睦家|中山|嘉会|指定|PUMCH|Fudan|Jiahui/i.test(names))
    return false
  const ages = statedAges(request)
  if (
    ages.length > 1 ||
    ages.some((age) => age < 18 || age > 120) ||
    (!ages.length && (!dob || !Number.isFinite(Date.parse(dob))))
  )
    return false
  const f = caseFacts(request)
  return (
    !f.conflictingHistory &&
    !f.prior.includes('radiation') &&
    f.distantMetastases === 'reported' &&
    !!f.spread?.some((s) => s.site === 'bone' && s.status === 'reported') &&
    !f.spread.some((s) => s.site === 'bone' && s.status !== 'reported')
  )
}

export function pricedBeamExample(request: string, refs: readonly Reference[], dob?: string | null) {
  if (!beamQuestion(request, dob)) return false
  const provider = refs.filter((r) => r.id === 'xhBeam')
  const guideline = refs.filter((r) => r.id === 'boneSchedules')
  if (provider.length !== 1 || guideline.length !== 1) return false
  const p = provider[0],
    g = guideline[0]
  return (
    !!p.departmentProof &&
    currentReference(p.departmentProof, ordinaryBeam.department) &&
    currentReference(p, ordinaryBeam.url) &&
    p.summary === ordinaryBeam.zh &&
    p.summaryEn === ordinaryBeam.en &&
    currentReference(g, 'https://doi.org/' + boneSchedules.doi) &&
    g.summary === boneSchedules.zh &&
    g.summaryEn === boneSchedules.en
  )
}

export function isPlanningForBeam(b: Pick<Budget, 'medical' | 'standard' | 'standardNote'>) {
  if (
    !/放疗定位|放疗计划|radiation planning|radiotherapy planning|radiation simulation/i.test(b.standard) ||
    !/(?:不含|不包括|未含|未计)[^。；]{0,40}(?:照射|放疗实施)|(?:exclude\w*|not includ\w*)[^;.]{0,55}(?:radiation delivery|irradiation|treatment sessions)/i.test(
      b.standardNote,
    )
  )
    return false
  return (
    b.medical.some(
      (r) => r.cny && /放疗定位|放疗计划|radiation planning|radiotherapy planning|simulation/i.test(r.item),
    ) &&
    !b.medical.some((r) =>
      /照射|放疗实施|放疗全程|全疗程|irradiation|beam delivery|treatment sessions/i.test(r.item),
    )
  )
}

// Keep a separately sourced example out of the initial consultation total.
// In particular it already includes simulation and planning at Xinhua.
export function showBeamExample(
  b: Budget,
  lang: string,
  request: string,
  refs: readonly Reference[],
  dob?: string | null,
) {
  if (
    (lang !== 'zh' && lang !== 'en') ||
    !b?.guide?.faq?.[2] ||
    !isPlanningForBeam(b) ||
    !pricedBeamExample(request, refs, dob)
  )
    return
  const zh = lang === 'zh'
  const amount = total.toLocaleString('en-US')
  const service = zh
    ? '若疼痛部位此前未照射，且医生认为适合分五次放疗，以上海新华医院普通收费为例，单部位的模拟定位、计划制定、验证各一次和五次适形光子照射共约 ' +
      amount +
      ' 元。'
    : 'If the painful site has not been irradiated and the team recommends five sessions, one example at Xinhua Hospital in Shanghai is CNY ' +
      amount +
      ' at standard rates for one simulation, one plan, one verification and five conformal photon sessions at one site.'
  const note = zh
    ? '这是另一种安排，已含定位和计划。诊查、其他检查及图像引导等加项另计。'
    : 'This is a separate example that already covers simulation and planning. Visits, other tests and additions such as image guidance are separate.'
  const systemic = /全身治疗|系统治疗|全身用药|systemic (?:drug|therapy|treatment)/i.test(request)
  const medication = systemic
    ? zh
      ? '全身治疗要先确定药物、剂量和周期。可请肿瘤科列出每周期药费、给药费和复查费，再估算整个阶段的开支。'
      : 'For systemic therapy, ask the oncology team to specify the drug, dose, cycle count and the cost of medicines, administration and tests per cycle.'
    : ''
  b.guide.faq[2] = [
    zh ? '如果需要实际照射，费用怎么估？' : 'How much could radiation treatment cost after planning?',
    [service, note, medication].filter(Boolean).join(zh ? '' : ' '),
  ]
  b.uncertainty = zh
    ? '页首金额只涵盖评估和定位准备。' + service
    : 'The headline covers assessment and planning only. ' + service
}
