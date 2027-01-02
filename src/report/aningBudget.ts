import { conflictingClaim } from './caseConsistency.js'
import type { CaseFacts } from './caseFacts.js'
import { procedureAndVisit } from './serviceScope.js'
import { alignDrugEstimate } from './treatmentCharges.js'
import { orderLiving, relevantLiving } from './pricing/living.js'
import { meaningfulBudgetText } from './feeLabels.js'
import { alignIncludedCharges } from './patientCostText.js'
import { reconcileScenarios } from './priceScenarios.js'
import { extendDraft } from './pricing/quantity.js'
import { incompatibleSites } from './pricing/rangeBasis.js'
import { isAlternative, overlapsBase } from './chargeScope.js'
import type { Evidence } from './pricing/catalog.js'
export { isOptionalReserve } from './chargeScope.js'
import { z } from 'zod'
import { budget, factors } from './aningSchema.js'
type Budget = z.infer<typeof budget>
type Range = Budget['alternativeCny']
export function total(items: Budget['medical']): Range {
  if (!items.length || items.some((i) => !i.cny)) return null
  // Published self-pay totals may include fen. Add the amounts as charged,
  // before converting the total to dollars.
  const [low,high] = items.reduce<[number, number]>(
    (a, b) => [a[0] + Math.round(b.cny![0] * 100), a[1] + Math.round(b.cny![1] * 100)],
    [0, 0],
  )
  return [low / 100,high / 100]
}
// A provider may serialize a complete range twice. Decode only two complete
// JSON numbers with an explicit array boundary. Never infer currency, scale,
// a missing bound or a price from prose. The ledger still validates every pair.
const encodedRange = /^\[\s*(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?\s*,\s*(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?\s*\]$/
function draftAmount(value:unknown) {
  // One accidental list wrapper around an intact pair is unambiguous.
  // Never flatten two charges, make up a bound, or assign a unit to prose.
  if(Array.isArray(value)&&value.length===1&&Array.isArray(value[0])&&
     value[0].length===2&&value[0].every(n=>typeof n==='number'&&Number.isFinite(n)))return value[0]
  if (typeof value !== 'string' || value.length > 72) return value
  const s = value.trim()
  return s === 'null' || encodedRange.test(s) ? JSON.parse(s) : value
}

type DraftRow = Record<string,unknown>
function rowObject(row:unknown):row is DraftRow {
  return !!row && typeof row === 'object' && !Array.isArray(row)
}

// Occasionally the three price reminders arrive as a single paragraph.
// Reuse the exact clauses only when each role is unambiguous. No prices,
// assumptions or clinical choices are synthesized during this conversion.
function structuredReminders(value: unknown) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || value.length > 1000) return
  const parts = value.trim().split(/[。；;]\s*|[，,]\s*(?=不含|不包括|未含|另计|excludes?\b|not including\b)|\.\s+(?=[A-Z])/u)
    .map(s => s.trim()).filter(Boolean)
  if (parts.length !== 3 || parts.some(s => s.length < 5 || !meaningfulBudgetText(s))) return
  const groups = [
    /^(?!不含|不包括|未含).*(?:只含|包含|涵盖|包括|covers?\b|includes?\b)/i,
    /(?:变化|变动|波动|上升|取决于|影响|var(?:y|ies)|depends? on|changes? with)/i,
    /^(?:不含|不包括|未含|另计|excludes?\b|not including\b)/i,
  ].map(pattern=>parts.filter(s=>pattern.test(s)))
  if (groups.some(group=>group.length!==1) || new Set(groups.flat()).size!==3) return
  return groups.map(([s])=>/[.!?。！？]$/.test(s)?s:s+(/\p{Script=Han}/u.test(s)?'。':'.'))
}

// A focused rewrite cannot add to a different field. Some replies echo
// explicitly unpriced conditions inside medical. Keep each condition once
// in extras, preserving the original wording and both independent row caps.
export function normalizeBudgetDraft(draft:DraftRow, fields?:string[], locale='zh', allowIncomplete=false) {
  const mayEdit = (key:string) => !fields || fields.includes(key)
  if (mayEdit('reminders') && !Array.isArray(draft.reminders)) {
    const combined = Object.hasOwn(draft, 'reminders') ? draft.reminders : draft.remarks
    const recovered = structuredReminders(combined)
    if (recovered) draft.reminders = recovered
  }
  if (mayEdit('alternativeCny') && Object.hasOwn(draft,'alternativeCny'))
    draft.alternativeCny = draftAmount(draft.alternativeCny)
  for (const key of ['medical','living','extras']) {
    const rows=draft[key]
    if (!mayEdit(key) || !Array.isArray(rows)) continue
    draft[key]=rows.map(row => {
      if(!rowObject(row))return row
      const normalized:DraftRow=Object.hasOwn(row,'cny')?{...row,cny:draftAmount(row.cny)}:row
      return key==='medical'&&normalized.unitCny!=null
        ?extendDraft({...normalized,unitCny:draftAmount(normalized.unitCny)},locale,allowIncomplete):normalized
    })
  }
  const {medical,extras}=draft
  // Optional metadata does not survive the public row schema. Check it
  // before projection. Only the incompatible rows need a new estimate.
  if(mayEdit('medical')&&Array.isArray(medical)){
    const supplied=medical.filter(rowObject).filter(r=>r.cny!=null&&r.billing!=='conditional'&&r.billing!=='included')
    for(const row of incompatibleSites(supplied))row.cny=allowIncomplete?null:undefined
  }
  if (!mayEdit('medical') || !Array.isArray(medical) || medical.length>25 ||
      !Array.isArray(extras) || extras.length>16) return
  const fixed:unknown[]=[]
  const options=[...extras]
  for (const row of medical) {
    if (!rowObject(row) || row.billing!=='conditional' || row.cny!==null ||
        typeof row.item!=='string' || typeof row.note!=='string') {
      fixed.push(row)
      continue
    }
    if (options.some(o=>rowObject(o) && o.billing==='conditional' && o.cny===null &&
        o.item===row.item && o.note===row.note && o.chartLabel===row.chartLabel)) continue
    if (!mayEdit('extras') || options.length>=16) return
    options.push(row)
  }
  if (fixed.length && fixed.length<medical.length) {
    draft.medical=fixed
    if (mayEdit('extras')) draft.extras=options
  }
}

// These are explanations of existing services. An invalid paraphrase must
// not displace its own source or trigger a new price request. Rebuild only
// the affected prose. Scope, currency, items and charges still go through
// the full evidence and clinical checks.
export function restoreBudgetCopy(draft: DraftRow, history: CaseFacts, locale: string) {
  const read = (value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const pairs = Object.entries(value)
      if (pairs.length === 1 && /^(?:text|description|answer|summary)$/i.test(pairs[0][0]))
        value = pairs[0][1]
    }
    if (typeof value !== 'string' || !value.trim() || value.length > 1200 ||
        !meaningfulBudgetText(value) || conflictingClaim(value, history)) return
    return value.trim()
  }
  const main = read(draft.standard), alt = read(draft.alternative)
  for (const [description, note] of [
    ['standardDescription', 'standardNote'], ['alternativeDescription', 'alternativeNote'],
  ] as const) {
    if (!Object.hasOwn(draft, description)) continue
    const body = read(draft[description]) || read(draft[note])
    if (body) draft[description] = body
    else delete draft[description]
  }
  if (!Object.hasOwn(draft,'planComparison')) return
  const summary = read(draft.planComparison)
  if (summary) {
    draft.planComparison = summary
    return
  }
  delete draft.planComparison
  if (!main || !alt || main === alt || draft.singlePlan === true) return
  const paired = procedureAndVisit(main, alt, locale)
  if (paired) draft.planComparison = paired
  else {
    const a = read(draft.standardDescription) || read(draft.standardNote)
    const b = read(draft.alternativeDescription) || read(draft.alternativeNote)
    if (!a || !b || a === b) return
    const copy = [a,b].map(s => /[。.!?！？]$/u.test(s) ? s : s + (locale === 'zh' ? '。' : '.')).join(locale === 'zh' ? '' : ' ')
    if (copy.length <= 1200) draft.planComparison = copy
  }
}

// Reject example labels in new drafts before storing or learning from them.
// Individual fields are repairable, so a bad reminder cannot reset a good fee.
export const estimate = budget.omit({ followingStage:true, firstMonthIncluded:true, guide:true, score: true, scoreBasis:true }).extend({
  medical: budget.shape.medical.max(9)
    .refine(rows=>rows.every(row=>!row.cny || row.cny[0]>0),'不能将可能不发生的加收项以零起价列入本次小计。明确包含项，未确定的服务单独列明。')
    .refine(rows=>rows.every(row=>meaningfulBudgetText(row.item) && meaningfulBudgetText(row.note)), '写出本次实际收费项目及其服务内容。'),
  stayDays: z.number().int().positive().max(730).optional(),
  living: z.preprocess(orderLiving,budget.shape.living.length(4)
    .refine(rows=>rows.every(row=>(!row.cny || row.cny[0]>0) && meaningfulBudgetText(row.item) && meaningfulBudgetText(row.note)) && relevantLiving(rows),
      '按一人住宿一晚、市内交通一天、餐饮一天、一次签证保险列生活费。每行只说明该项，不得混入医疗项目或多日合计。')),
  extras: budget.shape.extras.unwrap().max(16),
  costAdvice: budget.shape.costAdvice.refine(meaningfulBudgetText, '说明哪项费用会变化。'),
  reminders: budget.shape.reminders.length(3).refine(lines=>lines.every(meaningfulBudgetText) && new Set(lines.map(s=>s.trim())).size===3,'三条提醒分别说明本次服务、可能的变化和未含项目。'),
  factors: factors.optional(),
})
type Estimate = z.infer<typeof estimate>
export function review(x: Estimate) {
  if (x.extras.some((r) => overlapsBase(r, x)))
    return ['收费项目在本次方案和按需项目中重复出现。按实际服务范围仅保留一处。']
  if (x.extras.some((r) => isAlternative(r, x))) return ['独立方案不属于本次服务的附加收费。']

  const seen = new Set<string>()
  const issues: string[] = []
  for (const row of [...x.medical, ...x.extras, ...x.living]) {
    const key = row.item.toLowerCase().replace(/[\s，、（）()]/g, '')
    if (seen.has(key)) issues.push('重复项目 ' + row.item)
    seen.add(key)
  }
  return issues
}
export function finalizeEstimate(x: Estimate, locale: string, evidence?: Pick<Evidence,'records'|'scenarios'|'optionalPrices'|'budgetBasis'|'references'>, need=''): Budget {
  x = structuredClone(x)
  reconcileScenarios(x,locale,evidence,need)
  alignDrugEstimate(x,locale)
  const { factors: _ignored, stayDays: _unbooked, ...base } = x
  // Inputs are rates, never an authorised calendar. Keep the one-off charge
  // separate from the three daily amounts for every language and stage.
  alignIncludedCharges(x.medical,locale)
  const issues = review(x)
  if (issues.some(s=>s.startsWith('重复'))) throw Error('Overlapping budget lines')
  const schedule = base.schedule ?? {trips:[],arrival:null,treatmentDays:null,continuous:false}
  return budget.parse({...base, schedule:{...schedule,dailyLiving:true},score:0})
}
// The scene is shared by the estimate and the comparison. An actual
// hospital quote and an unnamed self-pay estimate have different evidence.
export const scope =
  '按本次就医阶段估算国际患者自费费用。未指定机构时，用医学和医疗费用知识独立估算同一家假设接诊机构、同次就医、同一配置下的实际自费开支。无需医院正式报价。按本次服务内容和用量逐项估算，勿把总价倒分或把某家医院的优惠当成通行价。以自然用语写出影响预算的具体条件。不引用推荐或合作机构的名义，不声称已经获得院方报价。若本次已计入支持用药或麻醉用药，除外项只写明细外的药费。门诊按一次问诊，住院按自费住院，注明服务范围。有合理依据就给预算范围。不得把门诊渠道写成住院计价依据。指定医院、院区、渠道或套餐时只用该处同项同范围且现行的收费依据。地点用于比较，不据此猜测住址或保险。同一项的上下限限定在同一家机构或同一种自费情景，接诊渠道、服务量、部位、规格、次数和包含项相同。普通部专家号、特需门诊、国际门诊分别估算，不能把不同渠道的最低和最高价合成区间。单次面谈咨询第二意见与书面意见、另约阅片或切片复核分开计费。以患者全额自费为准。公开服务价只用于对应的就诊渠道和项目，普通部不能套给国际部。不得跨院拼价、按比例猜测、用单项代替整项或套用医保支付标准、报销后个人自付额、采购价、押金、限价、起价和历史价。无法合理估算的数字用null，保留实际服务和影响费用的条件。'

// A repair sees the same evidence and accounting rules as the draft. Only
// describe fields the caller can return, so a prose edit cannot reprice a plan.
export function budgetTask(fields?: string[], treatment=false, knownLiving=false,preTravel=false) {
  const need = (...keys:string[]) => keys.some(k=>(!fields||fields.includes(k))&&
    (!preTravel||(!k.startsWith('alternative')&&k!=='planComparison')))
  const plan = need('standard','standardNote','standardDescription','medical','course')
  const alternative = need('alternative','alternativeNote','alternativeDescription','alternativeBasis','alternativeCny')
  return [
    fields ? '只修复requiredShape指定的顶层键。其他服务、数量和金额保持不变。correctionContext中有误的草稿仅供参考。'
      : '只返回requiredShape给出的顶层键。示例说明字段含义，禁止照抄。',
    (plan||alternative) && '标题只写科室或技术、服务类别和计费阶段，保留侧别与数量，不写长句或病史。具体适用条件在Description说明。Note说明本项包含和排除哪些服务。不要把可能增加费用的情形说成唯一原因。',
    treatment
      ? '按医生确认适用的治疗情景估算，不给出实施建议。standard、standardNote、course和medical必须指向同一治疗阶段。只报问诊或检查会遗漏患者询问的主要支出。'
      : '名称写本次就诊的具体服务。分清初诊、复阅原片、会诊、新检查和完整治疗。初诊讨论已有报告时只计该次诊查。计费单位不能决定临床方案。',
    '全份估算只用一个自费渠道。普通、国际、特需只能选一种，不用斜线合写，不把不同渠道作为区间两端。评估能否手术要依据术前信息，术后病理只指导后续治疗。未指定机构的自费估算不能称为院方报价，指定机构必须有同院同渠道同范围依据。只在金额字段写价格，不输出合计、推测的行程或评分。缺少必需项价格时保留该项，不称为全程总价。',
    need('medical','living','alternativeCny') && 'cny和alternativeCny只允许包含两个数字的JSON数组或null。数组依次填人民币元下限和上限，最多两位小数。数组、数字和null都不能加引号。requiredShape里的上下限是类型提示，不能原样输出或写成区间文字。金额相同也写两个数，不能用零代表未知。',
    plan && '术后另定的用药只写在extras和未含项。药费列入medical时，在项目名写出药物或类别及本次实际估算的月数、周期数或给药次数。“起始用药”“按每周期”“医生再定用量”不是数量。只在有明确计价数量时计入总额，不从常见疗程推算。',
    need('medical') && '先区分患者本次要买的服务和附带问题。只问初诊时，门诊内讨论现有报告随诊查计一次；独立病理阅片、重新取样和新增检查按需分开。仅有症状不可假定已经确诊或确定手术、放疗。需要两个阶段时，分别说清适用前提。只提供病史不等于需要重做检查。',
    need('medical') && '缺分型、靶点或治疗线数时不得推断其中一条路线适用。区分初评、确认治疗条件后才发生的支出和明确不含的服务。诊查费不能回答治疗预算。两者都问时保留后续治疗的条件及阶段。没有同院整项依据不得用药品价、押金或其他机构项目填入治疗费。',
    need('medical') && '治疗方案未定时，先核实患者所问阶段和已有病情依据，只为适用的服务列全额自费示例。用药名称、规格、包装数量、周期和给药服务必须能逐项对应，病例没有的处方不能写成已确定。区分购入整盒与按毫克收费、已含与另收。细胞治疗核对采集和回输观察两段，抵扣的定金不加收。',
    need('medical') && '先固定一种自费就医安排。medical每行cny是该项在本次范围内的全部金额。上下限须对应同一服务、同一计价数量及相容的费用情景，不拼接不同医院、病房、耗材等级、术式、额外治疗或并发症的极值。有依据的宽区间保留原值。说明实际影响因素，不自行压缩或按比例放大。已计入的项目不要再说另计。',
    need('medical') && '按日、次、侧、颌或周期收费时，写出所计数量。可线性计费且数量明确时，可填unitCny、unit和quantity，cny填null，由系统计算。不得用在华天数当住院天数、用封顶次数当治疗次数。住院合计写明一次住院，天数未定不要编造天数或把日价当总额。医师未确定的加项单列条件。研究观察值只供同阶段参考，不冒充医院报价。药品核对品名、规格、包装及数量，不假设赠药、折扣或商保。',
    treatment && need('medical') && '先列核心治疗或明确含核心治疗的整项，再列单独收费的必要环节。主治疗缺价时仍在medical保留该行并填null，不能移到extras。独立的初诊或会诊若已在alternative单独报价，不能再加入medical。不同阶段药物写清实际用量和时长。',
    need('medical') && 'medical只列standard实际计费的1至9项，整包可单列一行。备选方案只在alternativeCny填一次整项金额，备选的操作、住院、配套项目都不得写进medical。不同术式、技术或路径不能合并计算。联合治疗须明确先后关系及适用前提。不得将extras或标为conditional的行复制到medical。可选项目只在按需项目中说明条件。项目名、图表简称和备注须指向相同的收费服务，不把另收费的项目写进包含项。',
    need('extras') && 'extras最多16项，只写符合原提问的按需服务及何时需要，金额固定null。保留院区、渠道、项目组合、范围、单位和数量，不拆成单项凑价，不假设套餐除外项。',
    need('medical','extras') && '同一服务只有一种计价方式。整包已含的项目不得重复计费。只在院方拆开收费时才收的项目放extras。按次单价不能当疗程合计，计划验证与治疗时的影像引导要区分。',
    need('medical','reminders') && '检查方法、部位、数量和增强方式要一致。造影剂另计不等于增强扫描另计。不能用改做其他检查或扩大切除范围来确定高价端。提醒也按全额自费说明，不把医保、赠药或优惠资格当作估价条件。',
    (need('extras') || alternative) && '升级差价须基于同一方案，只允许一个upgrade。替换项目和独立方案各有范围。',
    !preTravel && need('planComparison','standard','alternative') && 'planComparison只比较上面两项实际服务。备选为初诊就说明面诊解决什么、何时才按治疗费估算，不要改为比较两种术式。两项都是治疗时，只解释影响选择的一个实际区别，如治疗部位、操作方式或后续安排。收费范围只写在各自Note和明细，比较句不承诺包含项目。用通俗的完整名称，术前选择和术后决定分开说。每种治疗的适用条件只写在各自的Description里，不合并成共同前提，不虚构一个仅做评估的方案。只有一种可选服务时写明下一步依据，不把以后再定费用当作第二方案。',
    need('standardNote','reminders','extras') && '区分住院期间与出院后的检查、药费和复查。若只在出院后另计，明细、提醒和问答都写出院后，不能省略时间或改成术后。尚未预约的服务不写成必需开支。',
    treatment && plan && '患者明确问手术加住院的总医疗费时，按一次完整住院估算。统一核对手术、麻醉、常规耗材、床位护理和住院期间常规检查用药，整包内不拆加。入院前门诊和出院后开支按所问范围单列。已有明确报价时按其实际包含项，不自行增补。',
    need('alternativeNote','standardNote') && '有金额就说明包含与排除的服务。标题只能列金额已覆盖的项目。按实际身体部位、数量、疗程和自费渠道估算，排除项也必须与该部位相关。不要默认高端耗材或把不同档次、额外手术混入常规方案的上限。涉及药物需明确药名或类别及本次药量、月数或周期数。需另决定的术后治疗只在说明中提及。未计价就说影响费用的服务和数量。直接对患者说，不复述字段说明、推算方式或写作要求。',
    need('alternativeCny') && '只在明确独立完整范围时估算alternativeCny，单纯升级差价或未确定检查组合用null。含用药的备选必须在本项写明按多少周期或几个月计价，不能借用主项或复查的时长。',
    alternative && '按患者已知病种、部位、侧别和治疗史选择，不得假设肿瘤在别的部位或另一个分期来凑备选。可比较一次专科初诊时，标题只写专科与初诊。区分讨论已有报告和病理会诊、原片重读、MDT、新检查、制订治疗计划，另计项目不能写成已包含。标题、说明和金额必须对应同一范围。',
    alternative && '备选没有整项金额时，保留适用条件，说清哪一步会决定费用、可提前询问哪些具体项目。不可声称已经估算、已经包含某项或比较两笔价格。只评估适用性时，名称也只写评估。',
    alternative && '若备选为初诊加检查且独立估算整项，备选说明明确这笔金额已含初诊和该检查。需要时才做不等于在这笔金额之外另收费。区分接诊医生看现有报告和另约的专科书面会诊。',
    !knownLiving && need('living') && 'living按顺序写住宿每晚、市内交通每天、餐饮每天、签证和旅行保险一次，旅行保险只作出行开支预留，不承诺承保本次治疗。前三项给一位患者的单价，最后一项给一人一次费用。除非患者明确说明陪同人数，否则不加陪护或家属的开支。不列机票或预备金。',
    '备注依据明细，用一句话说明费用包括什么、在哪种情况下会变化。标题和收费项目须属同一次就医阶段。用实际服务差异解释费用变化。不能仅凭患者带了资料就断言可省去检查或减免费用。不写记账提示，不给开支排序。',
    need('reminders') && '字段名为reminders，返回由三个字符串组成的数组，每条为不同的完整短句，不写金额或单价。结合本次收费项目，依次写涵盖哪些服务、什么情况会影响费用、哪些另计。直接回答，不要只填标题、序号或报价声明。',
  ].filter(Boolean).join('\n')
}
