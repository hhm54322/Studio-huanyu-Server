import type { GeneratedReport } from '../types.js'
import { consultationOption } from '../serviceScope.js'
import { hasParticleReference } from './courseBudget.js'

// An amount may be withdrawn after the draft (scope, channel, age of a
// source, or mutually exclusive services). Reconcile the rest of that card
// at the same point for the live result and the detached archive projection.
type Care = GeneratedReport['aning']

function questionFor(option: string, note: string, zh: boolean) {
  if(consultationOption(option))
    return zh?'请先确认一次门诊的诊查费、是否包含已有资料复核，以及补查和复诊是否另收费。'
      :'Ask what one consultation costs, whether it includes review of existing records and what tests or follow-up visits would cost separately.'
  if (/机器人|robot(?:ic)?[- ]assist/i.test(option)) {
    if (/髋|膝|置换|hip|knee|joint replacement/i.test(option))
      return zh
        ? '请在假体、住院天数和康复安排相同的条件下，询问使用机器人会增加哪些设备、耗材和影像费用。'
        : 'Ask how much robotic planning, equipment and supplies add for the same implant, hospital stay and rehabilitation.'
    return zh
      ? '请医院按相同的手术范围和住院安排，分别列出机器人使用费与专用器械费。'
      : 'Ask for the robotic system and instrument charges for the same operation and hospital stay.'
  }
  if (
    /种植牙|种植修复|穿颧|穿翼|义齿|半口|牙冠|implant[- ]supported|dental implant|zygomatic|denture/i.test(
      option,
    )
  )
    return zh
      ? '先通过影像评估骨量，再按需要修复的牙位和植体数量询价。可请诊所分别列出手术、临时牙和最终修复的费用。'
      : 'After the bone assessment, ask for a breakdown by tooth position and implant count, including surgery, temporary teeth and the final restoration.'
  if (
    /放化疗|放疗|照射|质子(?:束|放疗|治疗)|重离子|(?:chemo)?radiotherap|radiation|proton (?:beam|therapy)|IMRT|SBRT|SABR/i.test(
      option,
    )
  ) {
    const combined = /化疗|免疫|chemoradi|chemotherap|immunotherap/i.test(option)
    if (combined)
      return zh
        ? '医生明确照射次数和用药方案后，可请医院分别列出放疗、每周期药物和复查费用。'
        : 'Once the team agrees on treatment sessions and medicines, ask for the radiation cost, drug cost per cycle and follow-up fees.'
    if (
      /仅(?:含|限于?|做|指|包括)?(?:此次|本次|治疗前|一次)?(?:适用性|可行性|方案|专科|门诊)?评估|(?:assessment|review|consultation) only/i.test(option + ' ' + note) ||
      /适用性评估|suitability assessment/i.test(option)
    )
      return zh
        ? '先问一次方案评估是否需要重新阅片和制订计划。实际照射次数和疗程费用取决于评估结果。'
        : 'Ask whether the assessment requires a new scan review or treatment plan. The number and cost of treatment sessions depend on that review.'
    return zh
      ? '放疗科确定照射部位和次数后，可请医院将定位、计划设计与全程照射的费用分开列明。'
      : 'After the radiation oncologist confirms the treatment site and number of sessions, ask for separate costs for simulation, planning and all treatment sessions.'
  }
  if (/用药|药物|免疫|靶向|化疗|chemotherap|immunotherap|medication|drug treatment/i.test(option))
    return zh
      ? '选定用药方案后，按药名、剂量和预计周期数核对药费，并确认给药和复查是否另收费。'
      : 'Once a regimen is chosen, ask for the drug costs by dose and number of cycles, plus administration and follow-up fees.'
  if (/检查|检测|筛查|影像|病理|分期|testing|tests|imaging|pathology|screening|staging/i.test(option))
    return zh
      ? '先请医生看过已有报告，再按需要补做的项目和次数核对费用，问清是否还需另约复诊解读结果。'
      : 'Have your existing reports reviewed first. Ask which tests need repeating, what each costs and whether a separate visit is needed to go over the results.'
  if (/手术|切除|surgery|operation|resection|ectomy\b/i.test(option))
    return zh
      ? '手术方式明确后，可请医院按一次住院列出手术、麻醉、耗材和病房费用。'
      : 'Once the approach is confirmed, ask for the procedure, anaesthesia, supplies and room charges for one admission.'
  return zh
    ? '请专科根据你的检查结果列出实际需要的项目和次数，再确认哪些费用需另付。'
    : 'Ask your specialist which services you would need, how often, and which would cost extra.'
}

export function alignUnquotedOption(a: Care, lang: 'zh' | 'en') {
  const b = a.budget
  if (!b.alternative || b.singlePlan || b.alternativeCny || b.screeningOffers?.length) return
  const zh = lang === 'zh',
    before = b.alternative,
    note = b.alternativeNote || ''
  // Retain a separately verified, explicitly scoped reference for a
  // component. It is never promoted to a quote for the whole alternative.
  const itemReference = /(?:¥|CNY|RMB|USD)\s*[\d,]+|[\d.]+\s*万?\s*元/i.test(note)
  const onlyReview =
    /仅(?:限|含|做)?[^，。；]{0,16}(?:适用性|可行性|方案)?(?:评估|咨询)|(?:assessment|consultation|review) only/i
  const full = /完整疗程|全疗程|full course|complete course/i
  const mismatch =
    full.test(before) &&
    onlyReview.test(before) &&
    /(?:不含|未含|未计入)[^，。；]{0,6}照射|(?:excludes?|without) (?:radiation |treatment )?delivery/i.test(
      note,
    )
  b.alternative = before.replace(/(?:自费|费用|价格)?估算$|\s+(?:cost )?estimate$/i, '').trim() || before
  if (mismatch) {
    b.alternative = b.alternative
      .replace(/(?:完整疗程|全疗程)(?:（|\()仅(?:限)?([^）)]+)[）)]/, '$1')
      .replace(/(?:full|complete) course\s*\(([^)]+) only\)/i, '$1')
    b.alternativeDescription = zh
      ? '医生先结合病理和影像判断是否适合这项治疗，本次只讨论方案。'
      : 'The specialist reviews pathology and imaging to assess suitability. This visit is for assessment only.'
  }
  if (before !== b.alternative)
    for (const route of a.world.routes) {
      if (route.method === before && !route.local) route.method = b.alternative
    }
  if (b.planComparison)
    b.planComparison = b.planComparison
      .replace(/两笔预算|两份预算/g, '两种选择')
      .replace(/Both (?:budgets|estimates) cover/gi, 'Both options involve')
      .replace(/Both are one-admission surgical budgets/gi, 'Both options involve a single admission')
      .replace(/后者按(.{1,40}?)估算(?=。|$)/g, '后者采用$1')
      .replace(/备选是直接按(.+?)预算。/g, '备选是考虑$1。')
  if (
    b.planComparison &&
    /放疗|质子|重离子|radiation|radiotherapy|proton|heavy[- ]ion/i.test(b.alternative) &&
    /价格差得|价格差异很大|贵得多|much (?:cheaper|more expensive)/i.test(b.planComparison)
  )
    b.planComparison = zh
      ? '可先请放疗科比较照射范围和对周围器官的影响，再决定是否需要更换技术。'
      : 'Before choosing a technique, ask the radiation oncologist to compare tumour coverage and the effects on nearby organs.'
  if (b.alternativeDescription)
    b.alternativeDescription = b.alternativeDescription
      .replace(
        /[；。](?:目前只是(?:情景)?预算假设|本(?:情景)?估算不作为推荐|它解决的是[^。]+预算问题)[^。]*。?/g,
        '。',
      )
      .replace(/这里按一个疗程估算。/g, '')
      .replace(
        /^This is a separate (?:estimate|scenario) for (.+?), only if (.+)$/i,
        'Consider $1 only if $2',
      )
      .replace(/^(?:Budget|Scenario) assumes/i, 'This option involves')
  if (itemReference && hasParticleReference(a, lang)) return
  if(consultationOption(b.alternative)&&/用药周期|每周期|照射次数|每次照射|(?:number of|per|each) (?:cycles?|fractions?|session)|administration and tests/i.test(note)){
    b.alternativeNote=questionFor(b.alternative,note,zh)
    return
  }
  const stale =
    /金额暂缺|总价暂缺|按[^。；]{0,28}(?<!再)估算|(?:同口径|可比)(?:仅)?含|(?:这项|费用|自费|独立|术式|情景|^)(?:估算|预算)(?:，|；|。|含|包含|$)|加价项|(?:self-pay|add-on|separate|self-funded) (?:estimate|scenario) for|the estimate includes|only the added check costs are listed/i
  if (itemReference || mismatch || stale.test(note)) b.alternativeNote = questionFor(b.alternative, note, zh)
}
