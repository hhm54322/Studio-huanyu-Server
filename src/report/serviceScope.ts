import type { z } from 'zod'
import type { estimate } from './aningBudget.js'
import type { Evidence } from './pricing/catalog.js'
type Estimate = z.infer<typeof estimate>

// Distinguish the requested treatment site from the opposing dentition
// mentioned in a history. Ambiguous or bilateral requests are not narrowed.
const upperProcedure =
  /上颌窦|窦底提升|窦提升|穿颧|穿翼|颧骨种植|zygomatic|pterygoid|sinus (?:floor|lift|augmentation)/i
const placement = /种植|植入|植体|implant|all[ -]?on[ -]?[46]/i
const lower = /下颌|下牙|lower (?:jaw|arch)|mandibular/i
const upper = /上颌|上牙|upper (?:jaw|arch)|maxillary/i
export function lowerArchOnly(text: string) {
  if (
    !placement.test(text) ||
    !lower.test(text) ||
    /上下颌|双颌|两颌|both arches|bimaxillary|upper and lower|lower and upper/i.test(text)
  )
    return false
  const clauses = text.split(/[。；，,;.!?！]/)
  return !clauses.some((s) => upper.test(s) && (placement.test(s) || upperProcedure.test(s)))
}

export function inconsistentScope(x: Estimate) {
  const evaluation =
    /(?:仅含|只含|仅包括|仅限|只做|仅做|仅为|仅计)[^。；，,;]{0,15}(?:评估|检查|初诊)(?!、(?:植入|手术|治疗)|与治疗|及手术)|(?:assessment|evaluation|consultation)[ -]only/i
  const surgery =
    /手术|植体植入|种植体植入|照射|全疗程|细胞制备|回输|输注|制剂|细胞产品|化疗费|融合术|置换术|surgery|implant placement|irradiation|infusion|cell (?:product|manufactur)|arthroplasty/i
  const statedTreatment =
    /含[^。；;]{0,24}(?:、|与|及)(?:手术|植入|治疗|固定修复|回输|制剂|照射)/.test(
      x.standardNote.replace(/不含[^。；;]*/g, ''),
    )
  return (
    ((evaluation.test(x.standardNote) && !statedTreatment) ||
      (/第二诊疗意见评估$|仅评估$|assessment only$|second opinion only$/i.test(x.standard) &&
        !/治疗|手术|置换|放疗|种植|treatment|surgery/i.test(x.standard))) &&
    x.medical.some(
      (r) => surgery.test(r.item) && !/评估|检查|咨询|assessment|consultation/i.test(r.item),
    )
  )
}

// Alternative procedures must not both contribute to the base sum. Combined
// operations can have a single charge, implants and ancillary fees remain separate.
export function conflictingProcedures(rows: Estimate['medical']) {
  const procedures = rows.filter(
    (r) =>
      r.cny &&
      !/检查|评估|耗材|器械|植入物|假体|麻醉|术后|康复|药品|影像|assessment|implant|device|aftercare|rehab/i.test(
        r.item,
      ),
  )
  const fusion = /融合|fusion|TLIF|PLIF/i
  const decompression = /椎间孔镜|微创减压|椎管减压|discectomy|decompression/i
  const robotic = /机器人|robot/i
  const beam = /重离子|carbon[ -]?ion|heavy[ -]?ion/i
  const separate = (a: RegExp, b: RegExp) =>
    procedures.some((r) => a.test(r.item) && !b.test(r.item)) &&
    procedures.some((r) => b.test(r.item) && !a.test(r.item))
  if (separate(fusion, decompression)) return true
  if (separate(beam, /质子|proton/i)) return true
  return [/髋|hip/i, /膝|knee/i].some((joint) => {
    const replacements = procedures.filter(
      (r) =>
        joint.test(r.item) &&
        /置换|replacement|arthroplasty/i.test(r.item) &&
        !/加收|附加|增量|辅助费|surcharge|add.on/i.test(r.item),
    )
    return (
      replacements.some((r) => robotic.test(r.item)) &&
      replacements.some((r) => !robotic.test(r.item))
    )
  })
}
// A request for a treatment budget is distinct from an assessment-only visit.
export function treatmentBudgetRequested(text: string) {
  if (/(?:仅|只)(?:想|需|做|咨询|考虑|了解|要){0,3}(?:复核|检查|评估|咨询|初诊|会诊)|不(?:做|考虑|含)治疗|(?:evaluation|assessment|consultation)[ -]only/i.test(text))
    return false
  return /费用|价格|预算|报价|cost|budget|price|biaya|kos|preço|custo/i.test(text) &&
    /治疗|疗程|放疗|手术|置换|种植|修复|移植|输注|全程|treatment|surgery|implant|therapy|operation|tratamento|rawatan|pengobatan/i.test(text)
}
export function scopeInstruction(complaint: string) {
  const limits =
    '所有模块必须保持同一服务范围。若用户比较多种手术，基准方案标题必须明确采用的术式，不能写成第二诊疗意见评估，备选方案写另一种术式。用户明确询问整体或全程费用时，应列出包含治疗的假设情景，未确诊或条件待核实时明确前提，不建议治疗。若仅预算评估，不可在基准费用计入手术或完整治疗。若预算治疗，明确检查、治疗和复查包含范围，时间和费用口径一致。基准只选一种方案，互斥术式分列standard和alternative，严禁相加。联合手术按一次合并术式列项，材料等独立收费另列。'
  if (treatmentBudgetRequested(complaint)) return limits +
    '患者同时询问治疗费用，评估与治疗分开说明。基准情景按comparisonScope包含完整核心治疗，不能只列检查、会诊或计划。即使未决定是否治疗也应说明假设；无法合理估算的核心项目单列金额null，禁止将评估费与他国完整疗程比较。' +
    (lowerArchOnly(complaint) ? lowerInstruction(complaint) : '')
  return limits + (lowerArchOnly(complaint) ? lowerInstruction(complaint) : '')
}
function lowerInstruction(complaint: string) {
  return (
    '本次目标仅为下颌。对颌天然牙只是病史。所有章节限定为下颌服务，严禁列出上颌项目（含窦提升、穿颧、穿翼），不要在建议、清单或报价说明里提及它们。' +
    (/all[ -]?on[ -]?4/i.test(complaint)
      ? '如比较完整治疗，基准统一按单颌四枚植体及固定修复的假设估算，不得混用4到6枚或其他植体数量，不适用时另行评估。'
      : '')
  )
}

export function sectionConflict(key: string, value: unknown, complaint: string) {
  if (lowerArchOnly(complaint) && upperProcedure.test(JSON.stringify(value)))
    return '出现与下颌不匹配的上颌技术'
  if (
    key === 'budget' &&
    /质子|proton/i.test(complaint) &&
    /重离子|carbon[ -]ion/i.test(complaint)
  ) {
    const b = value as Estimate
    if (
      /粒子照射|粒子放疗|particle therapy/i.test(b.standard) &&
      !/质子|重离子|proton|carbon[ -]ion/i.test(b.standard)
    )
      return '两种粒子疗法不可混价，请明确基准和备选的技术名称，未明确时仅计评估'
  }
  if (key === 'budget' && conflictingProcedures((value as Estimate).medical))
    return '互斥术式混入基准费用。仅保留一套基准手术，其他术式放在备选，不能合计'
  if (key === 'budget' && treatmentBudgetRequested(complaint)) {
    const { standardNote, standard } = value as Estimate
    if (/(?:仅含|只含|仅限|仅计|只计|只包括|仅包括)[^，。；]{0,16}(?:复核|评估|检查|会诊)(?=[，。；]|$)|不含(?:完整|全程)?(?:放疗|治疗|手术|疗程)|(?:evaluation|assessment|consultation)[ -]only/i.test(standardNote) ||
        /^(?:第二诊疗意见|初诊|诊断)?(?:复核|评估|检查|会诊)$/.test(standard))
      return '仅列评估，不能与完整治疗比较。按所询的治疗情景补齐核心收费项目；缺乏估价时保留项目并填null'
  }
  if (key === 'budget' && inconsistentScope(value as Estimate))
    return '仅评估的范围与实际治疗明细不一致'
  return ''
}

export function checkServiceScope(
  raw: Estimate,
  prices: Evidence,
  complaint: string,
  locale: string,
) {
  if (!lowerArchOnly(complaint)) return
  const mismatch = (item: string) =>
    upperProcedure.test(item) || (upper.test(item) && placement.test(item))
  raw.extras = raw.extras.filter((row) => {
    if (!mismatch(row.item)) return true
    prices.flags.push('excluded_out_of_scope_extra')
    return false
  })
  for (const row of raw.medical) {
    if (!mismatch(row.item)) continue
    prices.flags.push('unpriced_scope_conflict')
    row.cny = null
    row.note =
      locale === 'zh'
        ? '与本次预算部位不符，暂停合计，请核实计费范围。'
        : 'Anatomical scope mismatch. Confirm billed services before calculating totals.'
  }
}
