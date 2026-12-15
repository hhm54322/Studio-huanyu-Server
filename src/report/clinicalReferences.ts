import type { z } from 'zod'
import type { aningSchema } from './aningSchema.js'
type Report = z.infer<typeof aningSchema>
// Process-local, versioned public references. No model responses or patient fields.
const nci = 'https://www.cancer.gov/types/'
const catalog = new Map([
  [
    '鼻咽癌',
    {
      url: nci + 'head-and-neck/hp/adult/nasopharyngeal-treatment-pdq',
      summary:
        '病理活检用于明确诊断。MRI、血浆EBV DNA等用于进一步评估，不能据单一指标推定分期。',
    },
  ],
  [
    '乳腺癌',
    {
      url: nci + 'breast/treatment',
      summary:
        '评估前需区分病理类型和分期，不能在缺少资料时预设分型或治疗路径。',
    },
  ],
  [
    '肺癌',
    {
      url: nci + 'lung',
      summary:
        '需先区分小细胞与非小细胞类型，不能在病理未明时将其中一种当成患者事实。',
    },
  ],
  [
    '肝癌',
    {
      url: nci + 'liver/hp/adult-liver-treatment-pdq',
      summary:
        '肝细胞癌的评估需结合肿瘤范围和基础肝功能，不能直接套用于肝转移或其他类型。',
    },
  ],
])
const centres = [
  {
    name: '中山大学肿瘤防治中心',
    city: '广州',
    service: '鼻咽科 · 鼻咽癌综合评估与放射治疗',
    url: 'https://www.sysucc.org.cn/bhk',
  },
  {
    name: '复旦大学附属肿瘤医院',
    city: '上海',
    service: '头颈肿瘤放射治疗 · 可咨询鼻咽癌放疗评估',
    url: 'https://www.shca.org.cn/Expert?code=6751',
  },
  {
    name: '中国医学科学院肿瘤医院',
    city: '北京',
    service: '放射治疗科 · 头颈肿瘤专业组',
    url: 'https://www.cicams.ac.cn/dzb/navigation/fangshe/detail/4024.html?_isa=1',
  },
]
export function knowledgeFor(disease: string) {
  const reference = catalog.get(disease)
  return {
    summary: reference?.summary,
    centres:
      disease === '鼻咽癌'
        ? centres.map(({ name, city, service }) => ({ name, city, service }))
        : undefined,
  }
}
export function verifyClinical(
  report: Report,
  disease: string,
  locale: string,
) {
  const { budget: b, world: w, team: t } = report
  const ref = catalog.get(disease),
    zh = locale === 'zh'
  if (ref)
    b.reminders.push(
      (zh
        ? '医学资料核对（2026-12-15）· ' + ref.summary
        : 'Clinical reference (2026-12-15)') +
        ' · NCI · ' +
        ref.url,
    )
  const check = zh ? '请由接诊医院核实' : 'Confirm with the receiving hospital'
  for (const h of t.hospitals) {
    if (
      !h.volume ||
      /\d|居首|领先|排名|最多|接诊量高|病例资源丰富/.test(h.volume)
    )
      h.volume = zh ? '未核实年度病例数' : check
    h.wait = zh ? '提交完整资料后向院方确认首诊与开治日期' : check
    if (!h.fee) h.fee = check
    const verified =
      zh && disease === '鼻咽癌' && centres.find((x) => x.name === h.name)
    if (verified) {
      h.city = verified.city
      h.profile = verified.service + ' · 院方资料 ' + verified.url
      h.international = '请先确认外籍自费接诊、翻译与材料要求。'
      h.mdt = '向医院确认会诊所需科室、资料和预约流程。'
    } else if (zh)
      h.profile = '候选机构，科室与接诊条件需向院方核实。' + h.profile
  }
  if (zh) {
    w.warning =
      '各地费用和等待时间为规划估算，未取得医院正式报价或排期。评分仅供方案比较。' +
      w.warning
    t.duration = '含出发准备与回国随访的规划时间 · ' + t.duration
    if (!t.optional) t.optional = '既往诊疗记录或外院检查原件（如有）'
  }
  for (const r of w.routes) {
    if (r.days && (!r.days[0] || r.days[1] > 365)) {
      r.days = null
      r.scores[2] = null
    }
    if (zh)
      r.wait = (r.days ? '规划参考，非院方排期。' : '排期待确认。') + r.wait
    if (/[%％]|治愈率|生存率|保证治愈/.test(r.outcome))
      r.outcome = zh
        ? '需结合病理、分期和随访口径评估，无法据此判断个人预后。'
        : check
  }
}

// Use one explicitly hypothetical basket across all sections, only for unclassified initial enquiries.
export function sharedScope(disease: string, complaint: string) {
  const general =
    '对比须保持同一服务范围与疗程，明确假设前提。评估费不能直接与治疗全程比较，若不适用或缺少可比依据必须说明并将不对应的金额填null。'
  if (
    !/未提供|未明确|未分期|尚不清楚|分期不详|刚确诊/.test(complaint) ||
    /复发|转移|手术|术后|已做|晚期|已接受|小细胞肺癌|[一二三四ⅠⅡⅢⅣ1-4]期|阳性|阴性|耐药|放疗|化疗/.test(
      complaint,
    )
  )
    return general
  const example =
    disease === '乳腺癌'
      ? '假设经评估可手术。常规比较术前评估、单次乳腺手术与住院、术后病理和首次复查，不含重建或后续放化疗。常规预算至少逐项列出术前评估、手术、麻醉、住院、病理、首次复查，打包项目说明包含范围；备选比较含重建的手术费用。'
      : disease === '肺癌'
        ? '仅为假设可手术的非小细胞肺癌费用示例。常规比较术前分期与评估、一次肺部切除手术、住院、病理和首次复查，不含后续系统治疗；备选仅比较非手术放疗评估情景。'
        : ''
  return (
    general +
    (example
      ? '以下仅供预算举例，不得推断患者符合该条件或建议治疗，各地同一栏沿用相同服务范围。' +
        example
      : '')
  )
}

// Guard explicit assertions about this patient's stage; do not convert hypothetical examples into diagnoses.
export function protectNarrative(text: string, complaint: string) {
  const stages =
    /(?:[ⅠⅡⅢⅣ一二三四1-4]|I{1,3}|IV)[ABC]?期|[早中晚]期|T[0-4]N[0-3]M[01]/gi
  const stated = new Set(
    complaint
      .replace(/(?:排除|非|不是|未证实|疑似|待排)[^，。；]*/g, '')
      .match(stages) ?? [],
  )
  return text
    .split(/(?<=[。！？])/)
    .map((sentence) => {
      if (
        /(?:生存率|治愈率|有效率|复发率)[^。；]{0,24}\d+(?:\.\d+)?[%％]|(?:保证治愈|包治愈|保证有效)/.test(
          sentence,
        )
      )
        return '个人预后需结合病理、分期及治疗反应评估。'
      const claim = sentence.match(
        /(?:你|您|患者)(?:目前|的病情|现已|已|属于|是|为|处于|确诊为|诊断为|分期为|的分期是){1,4}[^，。；]{0,8}/,
      )?.[0]
      if (
        claim &&
        !/假设|若|如果|是否|尚不|待|不确定/.test(sentence) &&
        (claim.match(stages) ?? []).some((s) => !stated.has(s))
      )
        return '分期需由接诊团队根据病历核实。'
      return sentence
    })
    .join('')
}

export function qualifyComparisons(report: Report, locale: string) {
  const { budget: b, world: w } = report
  if (locale !== 'zh') return
  if (!w.warning.includes('美元换算'))
    w.warning += ' 美元换算只供预算参考，非实时汇率。'
  if (
    /普通部\s*(?:[、和与或／/]|及)\s*(?:国际|特需|VIP)/i.test(b.standardNote)
  ) {
    const caution =
      '费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。'
    if (!b.standardNote.includes(caution))
      b.standardNote = caution + b.standardNote
    for (const row of w.routes.slice(0, 2)) row.scores[0] = null
  }
  const scope = (s: string) =>
    /重离子|碳离子|质子/.test(s)
      ? 'particle'
      : /立体定向|SBRT|SABR/i.test(s)
        ? 'stereotactic'
        : /IMRT|调强/i.test(s)
          ? 'imrt'
          : /手术|切除|重建/.test(s)
            ? 'surgery'
            : /仅.{0,7}评估/.test(s)
              ? 'assessment'
              : ''
  for (let i = 2; i < w.routes.length; i++) {
    const row = w.routes[i]
    const home = scope(
      i % 2 ? b.alternative + ' ' + b.alternativeNote : b.standard,
    )
    const away = scope(row.method)
    if (home && away && home !== away) {
      row.scores[0] = null
      if (!row.tech.includes('不宜直接比价'))
        row.tech = '与中国对应栏的技术或范围不同，不宜直接比价。' + row.tech
    }
  }
}
