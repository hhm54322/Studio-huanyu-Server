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
export const estimate = budget.omit({ guide:true, score: true, scoreBasis:true }).extend({
  medical: budget.shape.medical.max(9),
  stayDays: z.number().int().positive().max(730).optional(),
  living: budget.shape.living.length(4),
  extras: z.array(budget.shape.medical.element).max(4),
  reminders: budget.shape.reminders.length(3),
  factors: factors.optional(),
})
type Estimate = z.infer<typeof estimate>
export function review(x: Estimate) {
  if (x.extras.some((r) => overlapsBase(r, x)))
    return ['基准与另计重复出现PET-CT，仅保留为可选增量']
  if (x.extras.some((r) => isAlternative(r, x))) return ['替代方案不可作为增量']

  const seen = new Set<string>()
  const issues: string[] = []
  for (const row of [...x.medical, ...x.extras, ...x.living]) {
    const key = row.item.toLowerCase().replace(/[\s，、（）()]/g, '')
    if (seen.has(key)) issues.push('重复项目 ' + row.item)
    seen.add(key)
  }
  return issues
}
const labels = {
  ru: [
    'Доплата при необходимости',
    'Медицинские расходы с этим пунктом',
    'Лечение и проживание',
  ],
  mn: [
    'Нөхцөлт нэмэлт төлбөр',
    'Үүнийг оруулсан эмчилгээний нийт зардал',
    'Эмчилгээ ба амьжиргааны зардал',
  ],
  zh: ['按条件另计', '含此项的医疗合计', '医疗与生活合计'],
  en: [
    'Conditional extra',
    'Medical total with this item',
    'Medical and living costs',
  ],
  id: [
    'Tambahan bersyarat',
    'Total medis termasuk ini',
    'Biaya medis dan hidup',
  ],
  ms: [
    'Tambahan bersyarat',
    'Jumlah perubatan dengan item ini',
    'Kos perubatan dan sara hidup',
  ],
  pt: [
    'Adicional condicional',
    'Total médico com este item',
    'Tratamento e estadia',
  ],
}
export function finalizeEstimate(x: Estimate, locale: string, evidence?: Pick<Evidence,'records'>): Budget {
  x = structuredClone(x)
  reconcileScenarios(x,locale,evidence)
  const [extra, combined, trip] =
    labels[locale.split('-')[0] as keyof typeof labels] ?? labels.en
  const { factors: _ignored, stayDays: requestedDays, ...base } = x
  if (!base.schedule?.dailyLiving && !requestedDays) throw Error('Missing basis for a total living estimate')
  let stayDays = requestedDays ?? 1
  // Do not use the number of visits as calendar days for a continuous course.
  if (!x.schedule && locale === 'zh' && x.standard && x.course.includes(x.standard) && !/分次来|回国|间隔|分段/.test(x.course)) {
    const weeks = x.course.slice(x.course.indexOf(x.standard)+x.standard.length).match(
      /^[^。；，]{0,14}?(\d{1,2})\s*(?:[-~至到–—]\s*(\d{1,2}))?\s*周/i,
    )
    if (
      weeks &&
      stayDays < Number(weeks[1]) * 7 &&
      Number(weeks[2] ?? weeks[1]) >= Number(weeks[1])
    ) {
      stayDays = Number(weeks[2] ?? weeks[1]) * 7
      base.stay = '完整疗程按 ' + stayDays + ' 天计算生活预算，另需向医院确认评估和等候时间。'
    }
  }
  const extras = base.extras
  const unit =
    {
      zh: '天',
      en: 'days',
      pt: 'dias',
      id: 'hari',
      ms: 'hari',
      ru: 'дн.',
      mn: 'хоног',
    }[locale] ?? 'days'
  base.living = x.living.map((row, i) => {
    if (i === 3 || !row.cny) return row
    if (base.schedule?.dailyLiving) return row
    const [lo, hi] = row.cny
    return {
      ...row,
      cny: [Math.round(lo * stayDays), Math.round(hi * stayDays)],
      note: 'CNY ' + lo + '–' + hi + ' × ' + stayDays + ' ' + unit + ' · ' + row.note,
    }
  })
  const issues = review({ ...x, extras })
  if (issues.some((s) => s.startsWith('重复'))) throw Error('Overlapping budget lines')
  const fmt = (r: NonNullable<Range>) => 'CNY ' + r.map((n) => n.toLocaleString('en-US')).join('–')
  const additions = extras.map(row => {
    const sum = total([...base.medical, row])
    return [
      extra + ' · ' + row.item + (row.cny ? ' + ' + fmt(row.cny) : ''),
      row.note,
      sum ? combined + ' ' + fmt(sum) : '',
    ].filter(Boolean).join(' · ')
  })
  const tripTotal = base.schedule?.dailyLiving ? null : total([...base.medical, ...base.living])
  const advice = tripTotal ? [trip + ' ' + fmt(tripTotal), ...additions] : additions
  return budget.parse({
    ...base,
    extras,
    score: 0, // Computed once evidence and intake have been validated.
    reminders: [...advice, ...base.reminders],
  })
}
export const scope =
  '对比国家仅用于横向比较，不代表住址、国籍、签证、保险或出发地，禁止据此称患者来自某地。以患者能做预算决策为目标，先讲在中国能解决什么、适用前提，再给出下一步和最大不确定性。按国际患者全额自费、中国国际医院或国际门诊（海外用同等级国际自费渠道），按本次覆盖的阶段估算，不混用普通部门诊价格、医保报销价、VIP升级、复发救治与并发症极端开支。未取得国际患者价格时不得照搬公立收费标准。各地保持相同项目和治疗阶段，分开常规与替代；明确仅为模型情景估算，未取得医院报价。不能把单项技术价格当全疗程。未提供病理分期时明确标注假设，不当作个人方案。'
export const budgetPrompt = `仅输出对象，以下键全部必填。
benchmarkOnly 是不同来源的单项参照，不得写入个人报价或与估算相加。先固定医院渠道、操作部位、数量、计费单位和用药范围，再估价。对同一情景，先核实各金额与范围是否匹配。若源于不同耗材型号、服务次数、额外治疗或套餐差异，基准只给一个明确规格，按需增量另列，整项替换须扣除原项目。没有依据的上限不能靠加倍、按比例加价或跨渠道拼接。缺价解释时直接给有依据的分项与下一步，禁用待核实、待定等空话。
费用按服务范围分类。billingUnits约束计费单位，不用于决定临床方案。治疗与仅评估分开，medical只列基准的独立收费行。费用名写清按侧、按套、按次或周期数，note写包含范围。避免把套餐、限价、历史价或医保支付标准当作自费全价。有明确数量和同口径依据才计算。套餐已含的检查、麻醉、护理或药品不再单收，混合项目拆出确需另计的部分。假体全价和升级差价不可混淆，按次和按疗程不可共用一价。只有其他产品或历史公示价时，对应药品金额填null，说明所缺产品型号或计费范围，不能据此给出本例产品价格。必需项缺价时仍列在medical，全文不得描述为已有总额。备选按同一范围加价时，extras中只标一个upgrade差价，程序负责加总。
不预测在华天数或号源。按requiredShape第一层键返回治疗预算、生活单价和估算假设。不要输出schedule和stayDays。
disease 病名和待确认信息。不要输出 factors、可行性分数、技术排名或总分，系统独立核对资料。
standard须写明决定治疗周期的具体技术路径，保留部位和治疗方式。仅填写病种时，按专科初诊与资料复核评估，不预选治疗。明确要求治疗预算但未指定方式且可合理估算时，以常规路径作为预算假设，名称明确写常规或具体术式，并在standardNote说明假设；不能只写部位或笼统项目，也不推断个人适用性。尚需检查决定是否加做的手术、材料只列入extras，不并入基础费用。患者只咨询初诊时不预设治疗。
next 根据当前就医目标说明付费专业报告能核对的具体医院、专家和费用，无现成资料时先确认适用性，uncertainty 最大变数和如何消除。course 只写预算所涵盖的治疗阶段和计费次数假设。区分仅评估和做完治疗。planComparison 用一句话说明两类情景的关键区别。standardDescription、alternativeDescription 分别用一句话解释各方案的作用和适用限制，省略名称和价格，不重复报价构成，不作个体治疗建议。standard 常规基准情景名称，standardNote 写明机构口径、自费、疗程、包含和排除项、非正式报价。alternative 备选名称，alternativeNote 适用限制与同口径费用构成，alternativeCny 独立备选医疗总价。
medical 是1至9项不重叠的基准医疗明细；按实际收费单元拆分，检查、核心治疗、必要支持、复查等，打包收费不能重复计算，禁止凑数或兜底杂费，不要列预备金，任何按需另计项目只列extras，核对血检与复查、定位与打包照射无重叠。extras 是0至4个独立可选增量，每一项必须能单独加在基准上，note写触发条件、计价单位与假设，不得含粒子治疗、国际部升级、替代方案或已计入项目。非必要项目对总额影响大的优先，不含陪护、翻译和生活费。living 严格依序四项：住宿、市内交通、餐饮日常、签证保险备用金。前三项cny必须填每天的人民币单价区间，不填总价或住宿天数，最后一项填一次性总价。note只写计价依据，不重复单价天数。以上数组元素均为{item,cny,note}，item短名称，医疗明细可以另带chartLabel作为图例短名称（保留项目含义，省略细节，不带数字和价格），note说明包括什么、按几次或几天、价格变化原因、已带资料能否免重复。cny和alternativeCny用人民币元[低,高]或null。上下限必须是同一场景同一服务量的合理区间，不能拼接最便宜和最贵医院；不确定时保留不确定性，不可为了缩小跨度编造单价或精度。不自行输出合计。
costAdvice 解释最大开支和先询价的项目，reminders 三条字符串分别解释估价依据及局限、浮动因素、除外项。`
