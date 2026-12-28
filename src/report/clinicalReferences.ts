import { evaluationOnly } from './comparisonScope.js'
import { teamEvidence } from './pricing/teamEvidence.js'
import { dentalPartner } from './dentalKnowledge.js'
import { evidencedProviders } from './pricing/providers.js'
import { volumes } from './pricing/centres.js'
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
      summary: '病理活检用于明确诊断。MRI、血浆EBV DNA等用于进一步评估，不能据单一指标推定分期。',
    },
  ],
  [
    '乳腺癌',
    {
      url: nci + 'breast/treatment',
      summary: '评估前需区分病理类型和分期，不能在缺少资料时预设分型或治疗路径。',
    },
  ],
  [
    '肺癌',
    {
      url: nci + 'lung',
      summary: '需先区分小细胞与非小细胞类型，不能在病理未明时将其中一种当成患者事实。',
    },
  ],
  [
    '肝癌',
    {
      url: nci + 'liver/hp/adult-liver-treatment-pdq',
      summary: '肝细胞癌的评估需结合肿瘤范围和基础肝功能，不能直接套用于肝转移或其他类型。',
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
export function verifyClinical(report: Report, disease: string, locale: string) {
  const { budget: b, world: w, team: t } = report
  const ref = catalog.get(disease),
    zh = locale === 'zh'
  if (ref)
    b.reminders.push(
      (zh ? '医学资料核对（2026-12-15）· ' + ref.summary : 'Clinical reference (2026-12-15)') +
        ' · NCI · ' +
        ref.url,
    )
  const check = zh ? '请由接诊医院核实' : 'Confirm with the receiving hospital'
  const reviewed = report.pricing ? evidencedProviders(report.pricing) : []
  const checkedVolumes = report.pricing?.volumes ?? []
  if (report.pricing) report.pricing.volumes = []
  for (const h of t.hospitals) {
    if (h.contacts)
      h.contacts = h.contacts.filter((c) => !/(?:https?:|www\.|@|\d[\s().+\d-]{5,}\d)/i.test(c))
    h.wait = zh ? '尚未取得该专科的可预约日期' : check
    // A reviewed service price is not a signed offer from this institution.
    h.fee = zh ? '向院方索取分项报价' : 'Request an itemised hospital quote'
    h.feeLabel = zh ? '费用确认' : 'Price confirmation'
    h.volumeLabel = zh ? '年接诊量' : 'Annual volume'
    h.volume = zh ? '暂无可核实的公开数值' : 'No verified public figure'
    for (const record of checkedVolumes) {
      const source = volumes[record.id]
      if (
        h.name !== source.name ||
        h.city.replace(/市$/, '') !== source.city ||
        !source.specialty.test([disease, b.standard, h.tech].join(' '))
      )
        continue
      h.volumeLabel = source.scope
      h.volume = source.format(record.count.toLocaleString('en-US'))
      report.pricing?.volumes?.push(record)
      b.reminders.push(
        [
          h.name,
          h.volumeLabel,
          h.volume,
          '资料核对 ' + record.checkedAt.slice(0, 10),
          source.url,
        ].join(' · '),
      )
      break
    }
    const verified =
      zh &&
      (disease === '鼻咽癌' ? centres : reviewed).find(
        (x) => x.name === h.name && x.city === h.city.replace(/市$/, ''),
      )
    if (verified) {
      h.city = verified.city
      h.profile = verified.service

      h.international = '请先确认外籍自费接诊、翻译与材料要求。'
      h.mdt = '向医院确认会诊所需科室、资料和预约流程。'
    } else if (zh && h.name === dentalPartner.name && h.city === dentalPartner.city) {
      h.profile =
        '合作机构资料 · ' +
        dentalPartner.department +
        '。请按所选植体数量、修复材料和附加治疗分别核价。'
    } else if (zh) h.profile = '候选机构，科室与接诊条件需向院方核实。' + h.profile
    if (report.pricing) teamEvidence(h, report.pricing, zh)
  }
  if (zh) {
    w.warning =
      (evaluationOnly(report.budget.standard) ? '' : '费用为自费估算。请向医院分别确认门诊日期和开始治疗的时间。') + w.warning
    t.duration = '含出发准备与回国随访的规划时间 · ' + t.duration
    if (!t.optional) t.optional = '既往诊疗记录或外院检查原件（如有）'
  }
  for (const r of w.routes) {
    if (r.days && (!r.days[0] || r.days[1] > 365)) {
      r.days = null
      r.scores[2] = null
    }
    if (zh && r.days) r.wait = '规划参考，非院方排期。' + r.wait
    if (/[%％]|治愈率|生存率|保证治愈/.test(r.outcome))
      r.outcome = zh ? '需结合病理、分期和随访口径评估，无法据此判断个人预后。' : check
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
      : ''
  return (
    general +
    (example
      ? '以下仅供预算举例，不得推断患者符合该条件或建议治疗，各地同一栏沿用相同服务范围。' + example
      : '')
  )
}

// Guard explicit assertions about this patient's stage; do not convert hypothetical examples into diagnoses.
export function protectNarrative(text: string, complaint: string) {
  const stages = /(?:[ⅠⅡⅢⅣ一二三四1-4]|I{1,3}|IV)[ABC]?期|[早中晚]期|T[0-4]N[0-3]M[01]/gi
  const stated = new Set(
    complaint.replace(/(?:排除|非|不是|未证实|疑似|待排)[^，。；]*/g, '').match(stages) ?? [],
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
  const detail = locale==='zh'
    ? '缺少统一评价依据，技术和疗效不评分。研究样本、医院病例和全国治疗量不可混用。'
    : 'Technology and outcomes lack a shared scoring basis. Study samples, hospital caseloads and national totals are distinct.'
  const visit = evaluationOnly(b.standard)
  const reviewNote = locale === 'zh'
    ? '先看报价里有没有算上资料复核和补充检查。各地费用是自费估算，不能据此判断疗效。'
    : 'Check whether records review and extra tests are included. These self-pay estimates cannot predict treatment outcomes.'
  w.warning = (visit ? reviewNote : detail) + ' ' + w.warning
  w.interpretation = w.interpretation.map(line =>
    /(?:技术|疗效|生存率|治愈率).{0,12}(?:领先|标杆|第一|最高|最好|优于|高于)|(?:技术|疗效).{0,6}\d+(?:\.\d+)?分|(?:best|superior|highest|leading).{0,15}(?:outcomes?|efficacy|technology)/i.test(line) ? detail : line)
  // A model scenario and a unit tariff never establish a comparable pair of
  // current international quotes. Keep the estimates visible without ranking.
  if (
    report.pricing &&
    (report.pricing.records.length ||
      report.pricing.missing.length ||
      report.pricing.references?.length)
  ) {
    for (const row of w.routes) row.scores[0] = null
    if (!report.pricing.flags.includes('no_matched_episode_quotes'))
      report.pricing.flags.push('no_matched_episode_quotes')
    if (!visit) w.warning =
      (locale === 'zh'
        ? '缺少同一术式、支付渠道和服务范围的全程报价，费用不参与评分。'
        : 'Cost is unscored without comparable full-course quotes for the same procedure, payer and services. ') +
      w.warning
  }
  const fx = locale==='zh' && !w.warning.includes('美元换算') ? ' 美元换算只供预算参考，非实时汇率。' : ''
  if (w.warning.length + fx.length > 1200) {
    const clipped = w.warning.slice(0,1199-fx.length)
    const boundary = Math.max(clipped.lastIndexOf('。'),clipped.lastIndexOf('. '))
    w.warning = boundary >= 0 ? clipped.slice(0,boundary+1) : clipped.replace(/[\uD800-\uDBFF]$/, '') + '…'
  }
  w.warning += fx
  if (locale !== 'zh') return
  if (/普通部\s*(?:[、和与或／/]|及)\s*(?:国际(?!患者|病人|人士)|特需|VIP)/i.test(b.standardNote)) {
    const caution = '费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。'
    if (!b.standardNote.includes(caution)) b.standardNote = caution + b.standardNote
    for (const row of w.routes.slice(0, 2)) row.scores[0] = null
  }
  const scope = (s: string) =>
    /重离子|碳离子/.test(s) && /质子/.test(s)
      ? 'particle options'
      : /重离子|碳离子/.test(s)
        ? 'carbon'
        : /质子/.test(s)
          ? 'proton'
          : /椎间孔镜|椎间盘镜/.test(s) && !/融合/.test(s)
            ? 'endoscopy'
            : /脊柱融合|腰椎.{0,10}融合|椎间融合/.test(s)
              ? 'fusion'
              : /机器人/.test(s)
                ? 'robotic'
                : /髋|膝/.test(s) && /置换/.test(s)
                  ? 'joint'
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
    const home = scope(i % 2 ? b.alternative : b.standard)
    const away = scope(row.method)
    if (home && away && home !== away) {
      row.scores[0] = null
      if (!row.tech.includes('不宜直接比价'))
        row.tech = '与中国对应栏的技术或范围不同，不宜直接比价。' + row.tech
    }
  }
}
