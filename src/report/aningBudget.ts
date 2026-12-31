import { alignIncludedCharges } from './patientCostText.js'
import { reconcileScenarios } from './priceScenarios.js'
import { isAlternative, overlapsBase } from './chargeScope.js'
import type { Evidence } from './pricing/catalog.js'
export { isOptionalReserve } from './chargeScope.js'
import { z } from 'zod'
import { budget, factors } from './aningSchema.js'
type Budget = z.infer<typeof budget>
type Range = Budget['alternativeCny']
export function total(items: Budget['medical']): Range {
  if (!items.length || items.some((i) => !i.cny)) return null
  return items.reduce<[number, number]>((a, b) => [a[0] + b.cny![0], a[1] + b.cny![1]], [0, 0])
}
// Reject example labels in new drafts before storing or learning from them.
// Individual fields are repairable, so a bad reminder cannot reset a good fee.
function meaningfulBudgetText(value:string) {
  const s=value.trim().replace(/[。！？.!?]+$/u,'').trim()
  return !!s && !/^(?:[一二三四五六七八九十A-Z\d]|(?:生活|明细|项目|示例|样例|提醒|说明|备注|费用|生活费|item|example|placeholder|note|reminder|living(?: expenses?)?)\s*[-#]?\s*\d*|估算范围|波动因素|不含项目|独立收费项目|当次收费项目|本次哪项服务在什么条件下会改变费用|先询价|核实|待核实|询价|待询价|TBD|N\/?A|verify|ask for (?:a )?quote|price on request)$/iu.test(s)
}
export const estimate = budget.omit({ guide:true, score: true, scoreBasis:true }).extend({
  medical: budget.shape.medical.max(9).refine(rows=>rows.every(row=>meaningfulBudgetText(row.item) && meaningfulBudgetText(row.note)), '写出本次实际收费项目及其服务内容。'),
  stayDays: z.number().int().positive().max(730).optional(),
  living: budget.shape.living.length(4).refine(rows=>rows.every(row=>meaningfulBudgetText(row.item)), '生活费必须写明服务名称。'),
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
  '按本次就医阶段估算国际患者自费费用。未指定机构时以国际门诊或同等自费渠道的一种具体服务为例，有合理依据就给预算范围。指定医院、院区、渠道或套餐时只用该处同项同范围且现行的收费依据。地点用于比较，不据此猜测住址或保险。上下限对应同一服务量、部位、规格和次数。以患者全额自费为准。公开服务价只用于对应的就诊渠道和项目，普通部不能套给国际部。不得跨院拼价、按比例猜测、用单项代替整项或套用医保支付标准、报销后个人自付额、采购价、押金、限价、起价和历史价。无法合理估算的数字用null，保留实际服务和影响费用的条件。'

// A repair sees the same evidence and accounting rules as the draft. Only
// describe fields the caller can return, so a prose edit cannot reprice a plan.
export function budgetTask(fields?: string[]) {
  const need = (...keys:string[]) => !fields || keys.some(k=>fields.includes(k))
  const plan = need('standard','standardNote','standardDescription','medical','course')
  const alternative = need('alternative','alternativeNote','alternativeDescription','alternativeBasis','alternativeCny')
  return [
    fields ? '只修复requiredShape指定的顶层键。其他服务、数量和金额保持不变。correctionContext中有误的草稿仅供参考。'
      : '只返回requiredShape给出的顶层键。示例说明字段含义，禁止照抄。',
    '名称写本次就诊的具体服务。分清初诊、复阅原片、会诊、新检查和完整治疗。初诊讨论已有报告时只计该次诊查。计费单位不能决定临床方案。',
    '每项估算只用一种就诊渠道，普通部与国际门诊分开。未指定机构的自费估算不能称为院方报价，指定机构必须有同院同渠道同范围依据。只在金额字段写价格，不输出合计、推测的行程或评分。缺少必需项价格时保留该项，不称为全程总价。',
    need('medical','living','alternativeCny') && '金额用人民币元[低,高]或null，不能用零代表未知。',
    plan && '整包已含的服务不得再列。材料、药品、操作只在独立计费时分列，核心药品或制剂须单列或明确已含，不用技术费替代。按次、侧、周期或疗程标明数量和适用前提。',
    need('medical') && 'medical只列standard实际计费的1至9项，整包可单列一行。可选项目只在按需项目中说明条件。项目名、图表简称和备注须指向相同的收费服务，不把另收费的项目写进包含项。',
    need('extras') && 'extras最多16项，只写符合原提问的按需服务及何时需要，金额固定null。保留院区、渠道、项目组合、范围、单位和数量，不拆成单项凑价，不假设套餐除外项。',
    (need('extras') || alternative) && '升级差价须基于同一方案，只允许一个upgrade。替换项目和独立方案各有范围。',
    need('planComparison','standard','alternative') && 'planComparison只比较上面两项实际服务。结合患者的问题说明哪项检查结果、费用包含项或就诊安排会影响选择。两项都是治疗时直接比较治疗，不能虚构一个仅做评估的方案。只有一种可选服务时写明下一步依据，不把以后再定费用当作第二方案。',
    need('alternativeCny') && '只在明确独立完整范围时估算alternativeCny，单纯升级差价或未确定检查组合用null。',
    need('living') && 'living按顺序写住宿每晚、市内交通每天、餐饮每天、签证保险一次，前三项给单价，最后一项给一次费用。不列机票或预备金。',
    '备注依据明细，用一句话说明费用包括什么、在哪种情况下会变化。标题和收费项目须属同一次就医阶段。用实际服务差异解释费用变化。不能仅凭患者带了资料就断言可省去检查或减免费用。不写记账提示，不给开支排序。',
    need('reminders') && 'reminders为三句不同的完整短句。结合本次收费项目，依次写涵盖哪些服务、什么情况会影响费用、哪些另计。直接回答，不要只填标题、序号或报价声明。',
  ].filter(Boolean).join('\n')
}
